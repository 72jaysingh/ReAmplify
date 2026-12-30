import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Context } from "hono";
import type { Pool } from "pg";
import type { ModelPort, WebSearchPort } from "@reamplify/agents";
import type { JobQueue } from "@reamplify/probes/jobs";
import { AYI_CATEGORIES, fetchHackathonSubmissions, fetchPublicPage, type BuilderSubmission } from "@reamplify/ingest";
import { countUse } from "../pgstore.js";
import { corpusItemToRecord, type CorpusIndex } from "../library.js";
import { MemoryLabRepo, PostgresLabRepo } from "./repo.js";
import type { LabRouteDeps } from "./routes.js";
import { LabService, SELF_ID } from "./service.js";
import { independentOnly } from "./libraryItems.js";

/**
 * Builds the Lab for the running server from environment variables (documented in docs/LIVE_LAB.md):
 * LAB_SYNC_TOKEN, LAB_AUTO_SYNC_HOURS, LAB_DAILY_EVAL_PER_IP, LAB_DAILY_EVAL_GLOBAL, LAB_MAX_MODEL_CALLS, LAB_SELF_REPO, LAB_SELF_LIVE, LAB_SELF_VIDEO, LAB_SELF_CATEGORY.
 */
/** After the search provider answers that its quota is used up, every call fails at once for 30 minutes instead of being tried and refused. */
export function quotaGuard(inner: WebSearchPort, now: () => number = Date.now): WebSearchPort {
  let blockedUntil = 0;
  let reason = "";
  return {
    ...inner,
    async search(query: string, limit?: number) {
      if (now() < blockedUntil) throw new Error(reason);
      try {
        return await inner.search(query, limit);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/\b(432|429|402)\b|limit reached|quota|credits/i.test(msg)) { blockedUntil = now() + 30 * 60_000; reason = `${msg.slice(0, 140)} (search paused for 30 minutes)`; }
        throw e;
      }
    },
  } as WebSearchPort;
}
export function setupLab(o: { hosted: boolean; getPool: () => Promise<Pool>; dataFile: string; model: ModelPort | null; corpus: CorpusIndex; queue: JobQueue; search: WebSearchPort | null; env?: NodeJS.ProcessEnv }): LabRouteDeps {
  const env = o.env ?? process.env;
  let repo;
  if (o.hosted) repo = new PostgresLabRepo(o.getPool);
  else {
    let timer: NodeJS.Timeout | undefined;
    const mem: MemoryLabRepo = new MemoryLabRepo(() => {
      clearTimeout(timer);
      timer = setTimeout(() => { mkdirSync(dirname(o.dataFile), { recursive: true }); writeFileSync(o.dataFile, JSON.stringify(mem.snapshot())); }, 300);
    });
    if (existsSync(o.dataFile)) mem.load(JSON.parse(readFileSync(o.dataFile, "utf8")));
    repo = mem;
  }
  const selfRepo = env.LAB_SELF_REPO ?? "https://github.com/72jaysingh/ReAmplify";
  const service = new LabService({
    corpus: o.corpus,
    repo,
    model: () => o.model,
    probes: o.queue,
    search: o.search ? quotaGuard(o.search) : o.search,
    fetchPage: (u) => fetchPublicPage(u),
    independentRecords: async (text) => independentOnly(await o.corpus.search(text, 8)).map(corpusItemToRecord),
    fetchSubmissions: () => fetchHackathonSubmissions(),
    // A Builder Center article that a project links to: the same public endpoint the article page uses.
    linkedArticle: async (cid) => {
      if (!/^[A-Za-z0-9]{6,60}$/.test(cid)) return "";
      const params = new URLSearchParams({ type: "ARTICLE", cid: `/content/${cid}` });
      const r = await fetch(`https://api.builder.aws.com/cs/content?${params}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) return "";
      const j = (await r.json()) as { markdownDescription?: unknown };
      return typeof j.markdownDescription === "string" ? j.markdownDescription : "";
    },
    // ReAmplify's own entry: its public README is the write-up until the Builder Center project exists.
    selfSubmission: async (): Promise<BuilderSubmission | null> => {
      const m = selfRepo.match(/^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(\.git)?\/?$/);
      if (!m) return null;
      const r = await fetch(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/README.md`, { signal: AbortSignal.timeout(8000) });
      const readme = r.ok ? await r.text() : "";
      const category = env.LAB_SELF_CATEGORY ?? "workplace-efficiency";
      return {
        id: SELF_ID, title: "ReAmplify (self-evaluation)", authorName: "ZeCode Labs", authorAlias: null,
        categories: (AYI_CATEGORIES as readonly string[]).includes(category) ? [category] : [], tags: [category],
        githubUrl: selfRepo, liveUrl: env.LAB_SELF_LIVE ?? "https://reamplify.amplify.app", videoUrl: env.LAB_SELF_VIDEO ?? null,
        projectUrl: selfRepo, description: readme, publishedAt: null, updatedAt: null,
      };
    },
    maxModelCalls: Number(env.LAB_MAX_MODEL_CALLS ?? 60),
  });
  const perIp = Number(env.LAB_DAILY_EVAL_PER_IP ?? 3);
  const global = Number(env.LAB_DAILY_EVAL_GLOBAL ?? 40);
  const limitEvaluation = o.hosted
    ? async (c: Context) => {
        const ip = (c.req.header("x-forwarded-for") ?? "").split(",")[0]?.trim().slice(0, 64) || "unknown";
        const pool = await o.getPool();
        if (!(await countUse(pool, "lab-eval-ip", ip, perIp)).allowed) return { code: "daily_limit_ip", error: `This address has started its ${perIp} new evaluations for today. Finished evaluations can still be read. Try again tomorrow.` };
        if (!(await countUse(pool, "lab-eval-global", "all", global)).allowed) return { code: "daily_limit_global", error: "The Lab has reached its daily total of new evaluations. Finished evaluations can still be read. Try again tomorrow." };
        return null;
      }
    : undefined;
  const hours = Number(env.LAB_AUTO_SYNC_HOURS ?? 0);
  return { service, ...(env.LAB_SYNC_TOKEN ? { syncToken: env.LAB_SYNC_TOKEN } : {}), ...(limitEvaluation ? { limitEvaluation } : {}), ...(hours > 0 ? { autoSyncHours: hours } : {}), waitMs: 15_000 };
}
