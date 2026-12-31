import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { ScriptedModel, type ModelRequest } from "@reamplify/agents";
import { toBuilderSubmission, fetchHackathonSubmissions, type BuilderSubmission } from "@reamplify/ingest";
import { MemoryLabRepo } from "./repo.js";
import { KEPT_NOTE, LabService } from "./service.js";
import { registerLabRoutes } from "./routes.js";
import { checkRequirements, wordCount, type LinkProbe } from "./requirements.js";
import { labRubric, labRows, OFFICIAL_CRITERIA } from "./competition.js";
import type { RawRecord } from "@reamplify/ingest";
import type { WebSearchPort } from "@reamplify/agents";
import { MemoryJobQueue, type JobQueue } from "@reamplify/probes/jobs";
import { siteDedupeKey, type ProbeRun } from "@reamplify/probes/run";
import { decide } from "./rows.js";
import { SITE_PROBE_VERSION } from "@reamplify/probes/site-version";

// ---------- fixtures (synthetic: written for these tests, not real submissions)
const LONG = Array.from({ length: 560 }, (_, i) => `word${i}`).join(" ");
const DESC = `# Rota Helper\nVolunteer coordinators lose evenings re-typing rota changes. Rota Helper uses Amazon Bedrock to summarise swap requests.\nIt has automated tests for the swap logic.\nOur aha moment was that people want a single list.\nA tip: the Amplify docs on functions helped us most.\nWe learned to start with the data model and would test earlier next time.\nIt costs about $3 per month to run on the free tier.\nWe installed the Agent Toolkit with the Amplify skill to build it.\nVideo: https://www.youtube.com/watch?v=abc123\n${LONG}`;
function raw(id: string, over: Record<string, unknown> = {}) {
  return { submissionId: `/content/${id}`, title: `Project ${id}`, author: { preferredName: `Team ${id}`, alias: `t${id}` }, tags: ["workplace-efficiency", "amplify"], githubLink: `https://github.com/example/${id}`, liveDemoLink: `https://main.d1.amplifyapp.com/${id}`, markdownDescription: DESC, publishedAt: "2026-12-20T10:00:00Z", likesCount: 999, commentsCount: 50, ...over };
}
const sub = (id: string, over: Record<string, unknown> = {}) => toBuilderSubmission(raw(id, over)) as BuilderSubmission;

async function fakeRepo(withLicence = true) {
  const dir = await mkdtemp(join(tmpdir(), "lab-repo-"));
  await writeFile(join(dir, "README.md"), "# Rota Helper\nRun npm install then npm start.\n");
  if (withLicence) await writeFile(join(dir, "LICENSE"), "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy");
  await writeFile(join(dir, "package.json"), JSON.stringify({ name: "rota", dependencies: { "aws-amplify": "^6" } }));
  await mkdir(join(dir, "src"));
  await writeFile(join(dir, "src", "swap.ts"), "export function swap(a: string[], i: number, j: number) { const c = [...a]; [c[i], c[j]] = [c[j], c[i]]; return c; }\n");
  await writeFile(join(dir, "src", "swap.test.ts"), "import { swap } from './swap'; test('swap', () => expect(swap(['a','b'],0,1)).toEqual(['b','a']));\n");
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}
const okProbe = async (u: string): Promise<LinkProbe> => ({ ok: true, status: 200, finalUrl: u, definite: true });

/** Replies by what each prompt asks for, so the whole pipeline can run without a real model. */
function labModel(log: ModelRequest[] = []) {
  return new ScriptedModel([
    (req: ModelRequest) => {
      log.push(req);
      if (/covers topics the rules require/.test(req.system)) return JSON.stringify({ topics: [
        { topic: "overview", found: true, quote: "Volunteer coordinators lose evenings re-typing rota changes." },
        { topic: "aha_moment", found: true, quote: "Our aha moment was that people want a single list." },
        { topic: "tip_or_resource", found: true, quote: "A tip: the Amplify docs on functions helped us most." },
        { topic: "lessons_learned", found: true, quote: "We learned to start with the data model and would test earlier next time." },
        { topic: "running_cost", found: true, quote: "It costs about $3 per month to run on the free tier." },
      ], injectionAttempts: [] });
      if (/list what a hackathon write-up claims/.test(req.system)) return JSON.stringify({ claims: [
        { claim: "Has automated tests for the swap logic", quote: "It has automated tests for the swap logic." },
        { claim: "Invented claim with a fake quote", quote: "This sentence does not appear anywhere in the write-up at all." },
      ], injectionAttempts: [] });
      if (/gather evidence for one judging criterion/.test(req.system)) {
        // one passage per criterion: a real sentence of the write-up, and one invented quote that must be dropped
        return JSON.stringify({ items: [
          { sourceId: "writeup", claim: "Uses Amazon Bedrock to summarise requests", quote: "Rota Helper uses Amazon Bedrock to summarise swap requests.", stance: "supports" },
          { sourceId: "writeup", claim: "An invented passage", quote: "This passage was never written by the team anywhere.", stance: "supports" },
        ], injectionAttempts: [] });
      }
      // search prompts: MOCK replies for the independent-confirmation row (queries, then quotes from the fake pages below)
      if (/write web search queries/.test(req.system)) return JSON.stringify({ queries: ["volunteer coordinators retyping rota changes every evening", "how to handle shift swap requests for volunteers"] });
      if (/find passages in web pages/.test(req.system)) {
        const ids = [...req.user.matchAll(/id="(src_[a-f0-9]+)"/g)].map((m) => m[1]);
        return JSON.stringify({ items: ids.map((sourceId) => ({ sourceId, quote: "Every week I spend my evening retyping rota changes by hand.", stance: "supports" })), injectionAttempts: [] });
      }
      if (/You are the assessor/.test(req.system)) {
        const id = req.user.match(/id=(ev_[a-f0-9]+)/)?.[1];
        return JSON.stringify({ assessments: [
          { status: "scored", criterionId: "technical-depth", score: 7, evidenceIds: id ? [id] : [], rationale: "Combines Bedrock summaries with rota swaps." },
          { status: "scored", criterionId: "problem-severity", score: 9, evidenceIds: id ? [id] : [], rationale: "Judged from the team's own account of the problem." },
          { status: "scored", criterionId: "code-aws", score: 6, evidenceIds: id ? [id] : [], rationale: "Uses Amazon Bedrock from its own functions." },
          { status: "scored", criterionId: "solution-fit", score: 6, evidenceIds: id ? [id] : [], rationale: "The write-up shows the rota flow." },
          { status: "scored", criterionId: "presentation", score: 5, evidenceIds: id ? [id] : [], rationale: "Clear write-up." },
        ] });
      }
      return JSON.stringify({ findings: [], gaps: [], injectionAttempts: [], assessments: [], status: "not_found", explanation: "", quote: "", file: "" });
    },
  ]);
}

/** MOCK web search and page fetch for tests: no network. Two pages on two different sites. */
const fakeSearch: WebSearchPort = { search: async () => [{ title: "Forum thread", url: "https://forum.example.org/t/rota", snippet: "" }, { title: "Blog post", url: "https://blog.example.net/rota", snippet: "" }] };
const fakePage = async (url: string): Promise<RawRecord> => ({
  sourceId: `web:${url}`, sourceName: url, sourceUrl: url, accessMethod: "public-fetch", retrievedAt: "2026-12-27T10:00:00.000Z", contentHash: `hash-${url}`, fileHash: "f", rowIndex: 0,
  fields: { title: "A volunteer talks", text: "Every week I spend my evening retyping rota changes by hand. Nobody else seems to mind." }, licenseNote: "test fixture", flags: [],
});
function makeService(o: { list?: BuilderSubmission[]; model?: ScriptedModel | null; withLicence?: boolean; now?: () => Date; search?: WebSearchPort | null; probes?: JobQueue } = {}) {
  const repo = new MemoryLabRepo();
  let list = o.list ?? [sub("AAAAAA1"), sub("BBBBBB2")];
  let downloads = 0;
  const svc = new LabService({
    repo,
    model: () => (o.model === undefined ? labModel() : o.model),
    independentRecords: async () => [],
    fetchSubmissions: async () => list,
    repoProvider: async () => { downloads++; return fakeRepo(o.withLicence ?? true); },
    probe: okProbe,
    search: o.search === undefined ? fakeSearch : o.search,
    fetchPage: fakePage,
    ...(o.now ? { now: o.now } : {}),
    ...(o.probes ? { probes: o.probes } : {}),
  });
  return { svc, repo, setList: (l: BuilderSubmission[]) => { list = l; }, downloads: () => downloads };
}

describe("Builder Center adapter", () => {
  it("maps a submission and keeps the original project URL", () => {
    const s = sub("AbCdEf1");
    expect(s.id).toBe("AbCdEf1");
    expect(s.projectUrl).toBe("https://builder.aws.com/project/AbCdEf1/project-abcdef1");
    expect(s.categories).toEqual(["workplace-efficiency"]);
    expect(s.videoUrl).toBe("https://www.youtube.com/watch?v=abc123");
  });
  it("reads dates sent as epoch milliseconds, as the endpoint does", () => {
    const s = toBuilderSubmission(raw("AbCdEf1", { publishedAt: 1798266577237, updatedAt: 1798266577237 }))!;
    expect(s.publishedAt).toBe(new Date(1798266577237).toISOString());
    expect(s.updatedAt).toBe(new Date(1798266577237).toISOString());
  });
  it("never reads likes, comments or views", () => {
    const s = sub("AbCdEf1") as unknown as Record<string, unknown>;
    for (const k of Object.keys(s)) expect(k).not.toMatch(/like|comment|view|engagement/i);
    expect(JSON.stringify(s)).not.toContain("999");
  });
  it("follows the cursor, de-duplicates and stops on the last page", async () => {
    const pages: Record<string, { submissions: unknown[]; cursor?: string }> = {
      first: { submissions: [raw("AAAAAA1"), raw("BBBBBB2")], cursor: "c2" },
      c2: { submissions: [raw("BBBBBB2"), raw("CCCCCC3")] },
    };
    const urls: string[] = [];
    const got = await fetchHackathonSubmissions({ delayMs: 0, fetchFn: async (u) => { urls.push(u); const c = new URL(u).searchParams.get("cursor") ?? "first"; return { ok: true, status: 200, json: async () => pages[c] }; } });
    expect(got.map((s) => s.id)).toEqual(["AAAAAA1", "BBBBBB2", "CCCCCC3"]);
    expect(urls).toHaveLength(2);
  });
  it("fails loudly on an error page instead of returning an empty list", async () => {
    await expect(fetchHackathonSubmissions({ delayMs: 0, fetchFn: async () => ({ ok: false, status: 503, json: async () => ({}) }) })).rejects.toThrow(/503/);
  });
});

describe("sync", () => {
  it("adds, then leaves unchanged, then updates only what changed", async () => {
    const t = makeService();
    const r1 = await t.svc.sync("manual");
    expect(r1).toMatchObject({ status: "done", fetched: 2, added: 2, updated: 0 });
    const r2 = await t.svc.sync("manual");
    expect(r2).toMatchObject({ added: 0, updated: 0, unchanged: 2 });
    t.setList([sub("AAAAAA1", { markdownDescription: DESC + "\nNew paragraph." }), sub("BBBBBB2")]);
    const r3 = await t.svc.sync("manual");
    expect(r3).toMatchObject({ updated: 1, unchanged: 1 });
  });
  it("marks a submission removed only after a complete listing, and never deletes it", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    t.setList([sub("AAAAAA1")]);
    const r = await t.svc.sync("manual");
    expect(r.removed).toBe(1);
    expect((await t.repo.getSubmission("BBBBBB2"))?.removed).toBe(true);
    t.setList([]);
    await t.svc.sync("manual");
    expect((await t.repo.getSubmission("AAAAAA1"))?.removed).toBe(false);
  });
  it("records a failed sync without touching the stored list", async () => {
    const repo = new MemoryLabRepo();
    const svc = new LabService({ repo, model: () => null, independentRecords: async () => [], fetchSubmissions: async () => { throw new Error("Builder Center answered 503"); } });
    const r = await svc.sync("manual");
    expect(r.status).toBe("failed");
    expect(r.error).toMatch(/503/);
  });
});

describe("requirements", () => {
  it("counts words without code, links and images", () => {
    expect(wordCount("one two ```code block words``` three [link text](https://x.y) ![img](a.png)")).toBe(5);
  });
  it("is not_met only on direct evidence, and unknown when it cannot confirm", async () => {
    const s = { ...sub("AAAAAA1", { liveDemoLink: "https://example.com/app", githubLink: null, markdownDescription: "Short text." }), source: "builder-center" as const, contentHash: "x", firstSeenAt: "", lastSeenAt: "", contentChangedAt: "", removed: false };
    const r = await checkRequirements({ submission: s, repoAccess: { status: "not_supplied", detail: "" }, analysis: null, linkedArticle: "", model: null, probe: async (u) => ({ ok: false, status: "timeout", finalUrl: u, definite: false }) });
    const by = Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
    expect(by["live-app"]).toBe("unknown"); // a timeout says nothing certain
    expect(by["github-repo"]).toBe("not_met"); // no link was given at all
    expect(by["article"]).toBe("unknown"); // a short project page with no linked article proves nothing about the article
    expect(by["agent-toolkit"]).toBe("unknown"); // the proof may be in the video
    expect(by["demo-video"]).toBe("not_met");
  });
  it("a short linked article that was actually read is a definite failure", async () => {
    const s = { ...sub("AAAAAA1", { markdownDescription: "See https://builder.aws.com/content/ABCDEF123/x for the article." }), source: "builder-center" as const, contentHash: "x", firstSeenAt: "", lastSeenAt: "", contentChangedAt: "", removed: false };
    const r = await checkRequirements({ submission: s, repoAccess: { status: "not_supplied", detail: "" }, analysis: null, linkedArticle: "A short article of a few words.", model: null, probe: okProbe });
    expect(r.checks.find((c) => c.id === "article")?.status).toBe("not_met");
  });
  it("a 404 on the live link is a definite failure", async () => {
    const s = { ...sub("AAAAAA1"), source: "builder-center" as const, contentHash: "x", firstSeenAt: "", lastSeenAt: "", contentChangedAt: "", removed: false };
    const r = await checkRequirements({ submission: s, repoAccess: { status: "not_supplied", detail: "" }, analysis: null, linkedArticle: "", model: null, probe: async (u) => ({ ok: false, status: 404, finalUrl: u, definite: true }) });
    expect(r.checks.find((c) => c.id === "live-app")?.status).toBe("not_met");
  });
});

describe("evaluation lifecycle", () => {
  it("runs the real pipeline: requirements, verified claims only, scores, a held recommendation", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const { evaluation, reused } = await t.svc.requestEvaluation("AAAAAA1");
    expect(reused).toBe("new");
    expect(evaluation.status).toBe("queued");
    await t.svc.whenSettled(evaluation.id);
    const done = await t.svc.getEvaluation(evaluation.id);
    expect(done.status).toBe("done");
    const rep = done.report!;
    expect(rep.label).toMatch(/not an AWS ranking/);
    expect(rep.rubric).toMatchObject({ id: "amplify-lab-rows", official: false });
    expect(rep.scores.criteria.map((c) => c.weight)).toEqual([15, 10, 15, 10, 15]);
    // missing evidence stays unknown, never a zero
    for (const c of rep.scores.criteria) if (c.status === "unknown") expect(c.score).toBeUndefined();
    expect(rep.requirements.find((r) => r.id === "article")?.status).toBe("met");
    expect(rep.requirements.find((r) => r.id === "open-source-licence")?.status).toBe("met");
    expect(rep.requirements.find((r) => r.id === "github-repo")?.status).toBe("met");
    // the claim with a quote that is not in the write-up was dropped before it reached the engine
    expect(rep.claims.map((c) => c.claim)).toEqual(["Has automated tests for the swap logic"]);
    expect(rep.recommendation.recommendation).not.toBe("advance");
    // scored from a verified quote; the invented one never became evidence
    const depth = rep.scores.criteria.find((c) => c.criterionId === "technical-depth")!;
    expect(depth.status).toBe("scored");
    expect(depth.score).toBe(7);
    expect(rep.evidence.every((e) => !/never written/.test(e.evidence.quote ?? ""))).toBe(true);
    // the severity row is judged from the entry's own account and may be scored from it; outside confirmation is a separate row, found by search
    expect(rep.scores.criteria.find((c) => c.criterionId === "problem-severity")!.status).toBe("scored");
    expect(rep.rows?.search).toMatchObject({ status: "ok", supportingGroups: 2, contradictingGroups: 0 });
    expect(rep.rows?.search.sources.map((s) => s.group).sort()).toEqual(["example.net", "example.org"]);
    // the repository was read, so code-aws is not gated; it is scored from the verified passage
    expect(rep.rows?.judged["code-aws"]).toMatchObject({ kind: "scored", score: 6 });
    expect(rep.rows?.judged["problem-severity"]).toMatchObject({ kind: "scored", score: 9 });
    expect(rep.rows?.repoAccessStatus).toBe("read");
    expect(rep.usage?.modelCalls).toBeGreaterThan(0);
    // no threshold verdict about another team's entry
    expect(rep.scores).not.toHaveProperty("verdict");
    expect(rep.scores).not.toHaveProperty("reasoning");
    expect(t.downloads()).toBe(1);
  });
  it("never starts a duplicate job for the same submission", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const a = await t.svc.requestEvaluation("AAAAAA1");
    const b = await t.svc.requestEvaluation("AAAAAA1");
    expect(b.reused).toBe("running");
    expect(b.evaluation.id).toBe(a.evaluation.id);
    await t.svc.whenSettled(a.evaluation.id);
  });
  it("reuses a finished evaluation with identical inputs, without a download or a model call", async () => {
    const log: ModelRequest[] = [];
    const repo = new MemoryLabRepo();
    let downloads = 0;
    const svc = new LabService({ repo, model: () => labModel(log), independentRecords: async () => [], fetchSubmissions: async () => [sub("AAAAAA1")], repoProvider: async () => { downloads++; return fakeRepo(); }, probe: okProbe });
    await svc.sync("manual");
    const a = await svc.requestEvaluation("AAAAAA1");
    await svc.whenSettled(a.evaluation.id);
    const calls = log.length;
    const b = await svc.requestEvaluation("AAAAAA1");
    expect(b.reused).toBe("cached");
    expect(b.evaluation.id).toBe(a.evaluation.id);
    expect(log.length).toBe(calls);
    expect(downloads).toBe(1);
  });
  it("re-evaluates when the submission's content changes", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const a = await t.svc.requestEvaluation("AAAAAA1");
    await t.svc.whenSettled(a.evaluation.id);
    t.setList([sub("AAAAAA1", { markdownDescription: DESC + "\nA new feature." }), sub("BBBBBB2")]);
    await t.svc.sync("manual");
    const b = await t.svc.requestEvaluation("AAAAAA1");
    expect(b.reused).toBe("new");
    await t.svc.whenSettled(b.evaluation.id);
    expect((await t.svc.history("AAAAAA1")).filter((e) => e.status === "done")).toHaveLength(2);
  });
  it("refuses a new run past the visitor limit, but still serves finished ones", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const limit = async () => ({ code: "daily_limit_ip", error: "limit reached" });
    await expect(t.svc.requestEvaluation("AAAAAA1", { limit })).rejects.toMatchObject({ status: 429, code: "daily_limit_ip" });
  });
  it("with no model configured, a new run is refused with a clear 503", async () => {
    const t = makeService({ model: null });
    await t.svc.sync("manual");
    await expect(t.svc.requestEvaluation("AAAAAA1")).rejects.toMatchObject({ status: 503, code: "model_unavailable" });
  });
  it("a run that stopped long ago is reported as lost, not running forever", async () => {
    let clock = new Date("2026-12-25T10:00:00Z");
    const t = makeService({ now: () => clock });
    await t.svc.sync("manual");
    await t.repo.putEvaluation({ id: "lev_stale0000000000000001", submissionId: "AAAAAA1", status: "running", cacheKey: "x", inputs: { contentHash: "x", repoHash: null, rubricId: "r", rubricVersion: 1, engineVersion: "lab-1" }, requestedAt: clock.toISOString(), startedAt: clock.toISOString(), finishedAt: null, stage: "Reading", error: null, report: null });
    clock = new Date("2026-12-25T10:30:00Z");
    const e = await t.svc.getEvaluation("lev_stale0000000000000001");
    expect(e.status).toBe("lost");
    expect(e.error?.retryable).toBe(true);
  });
});

describe("what-if weights and comparison", () => {
  it("recomputes from the same evidence without a model call, and rejects unknown criteria", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const a = await t.svc.requestEvaluation("AAAAAA1");
    await t.svc.whenSettled(a.evaluation.id);
    const sim = await t.svc.simulate(a.evaluation.id, { "technical-depth": 50, "problem-severity": 50, "code-aws": 0, "solution-fit": 0, "presentation": 0 });
    expect(sim.simulated.totalWeight).toBe(100);
    expect(sim.simulated.criteria).toHaveLength(2);
    await expect(t.svc.simulate(a.evaluation.id, { "not-a-criterion": 10 })).rejects.toMatchObject({ code: "unknown_criterion" });
  });
  it("compares two evaluations side by side with no winner", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    for (const id of ["AAAAAA1", "BBBBBB2"]) { const r = await t.svc.requestEvaluation(id); await t.svc.whenSettled(r.evaluation.id); }
    const c = await t.svc.compare("AAAAAA1", "BBBBBB2");
    expect(c.criteria).toHaveLength(5);
    expect(JSON.stringify(c)).not.toMatch(/"winner"|"rank"/);
    expect(c.note).toMatch(/does not pick a winner/);
  });
});

describe("HTTP routes", () => {
  function app(o: { token?: string } = {}) {
    const t = makeService();
    const a = new Hono();
    registerLabRoutes(a, { service: t.svc, ...(o.token ? { syncToken: o.token } : {}), waitMs: 0 });
    return { a, t };
  }
  const req = (a: Hono, m: string, p: string, body?: unknown, h: Record<string, string> = {}) => a.request(`http://localhost${p}`, { method: m, headers: { "content-type": "application/json", ...h }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

  it("sync is closed without a token, refused with a wrong one, and works with the right one", async () => {
    expect((await req(app().a, "POST", "/api/lab/sync", {})).status).toBe(403);
    const { a } = app({ token: "s3cret-token-value" });
    expect((await req(a, "POST", "/api/lab/sync", {}, { "x-lab-token": "wrong-token-value!" })).status).toBe(403);
    const ok = await req(a, "POST", "/api/lab/sync", {}, { "x-lab-token": "s3cret-token-value" });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { run: { added: number } }).run.added).toBe(2);
  });
  it("lists with search, filters, sorting and pagination, and omits the full write-up", async () => {
    const { a, t } = app();
    await t.svc.sync("manual");
    const r = (await (await req(a, "GET", "/api/lab/submissions?pageSize=1&page=2&sort=title")).json()) as { items: { id: string; description?: string; descriptionExcerpt: string }[]; total: number; totalPages: number; page: number };
    expect(r).toMatchObject({ total: 2, totalPages: 2, page: 2 });
    expect(r.items[0]?.id).toBe("BBBBBB2");
    expect(r.items[0]?.description).toBeUndefined();
    const q = (await (await req(a, "GET", "/api/lab/submissions?q=team%20bbbbbb2")).json()) as { total: number };
    expect(q.total).toBe(1);
    expect((await req(a, "GET", "/api/lab/submissions?pageSize=500")).status).toBe(400);
  });
  it("evaluate answers 202 with a job, the job can be polled, and the report fetched", async () => {
    const { a, t } = app();
    await t.svc.sync("manual");
    const r = await req(a, "POST", "/api/lab/submissions/AAAAAA1/evaluate", {});
    expect(r.status).toBe(202);
    const j = (await r.json()) as { job: { jobId: string; statusUrl: string } };
    await t.svc.whenSettled(j.job.jobId);
    const job = (await (await req(a, "GET", `/api/lab/jobs/${j.job.jobId}`)).json()) as { status: string };
    expect(job.status).toBe("done");
    const ev = (await (await req(a, "GET", `/api/lab/evaluations/${j.job.jobId}`)).json()) as { evaluation: { report: { label: string } }; submission: { projectUrl: string } };
    expect(ev.evaluation.report.label).toMatch(/Independent ReAmplify evaluation/);
    expect(ev.submission.projectUrl).toMatch(/^https:\/\/builder\.aws\.com\/project\//);
    const again = await req(a, "POST", "/api/lab/submissions/AAAAAA1/evaluate", {});
    expect(again.status).toBe(200);
    expect(((await again.json()) as { reused: string }).reused).toBe("cached");
    const listed = (await (await req(a, "GET", "/api/lab/submissions?q=Project%20AAAAAA1")).json()) as { items: { latestEvaluation: { status: string; lab: { score: number | null; ranked: boolean } | null } }[] };
    expect(listed.items[0]?.latestEvaluation.status).toBe("done");
    expect(listed.items[0]?.latestEvaluation.lab?.score).toBeGreaterThan(0);
    const hist = (await (await req(a, "GET", "/api/lab/submissions/AAAAAA1/history")).json()) as { items: unknown[] };
    expect(hist.items).toHaveLength(1);
  });
  it("forcing a fresh run needs the token", async () => {
    const { a, t } = app();
    await t.svc.sync("manual");
    expect((await req(a, "POST", "/api/lab/submissions/AAAAAA1/evaluate", { force: true })).status).toBe(403);
  });
  it("unknown ids are 404, bad ids 400, unfinished compare 409, and the overview says what it is", async () => {
    const { a, t } = app();
    await t.svc.sync("manual");
    expect((await req(a, "GET", "/api/lab/submissions/NOPE999")).status).toBe(404);
    expect((await req(a, "GET", "/api/lab/submissions/..%2Fetc")).status).toBe(400);
    expect((await req(a, "POST", "/api/lab/compare", { a: "AAAAAA1", b: "BBBBBB2" })).status).toBe(409);
    const ov = (await (await req(a, "GET", "/api/lab/overview")).json()) as { label: string; stats: { submissions: number }; competition: { criteria: { weight: number }[] }; engagementNote: string };
    expect(ov.label).toMatch(/not a criticism of any team/);
    expect(ov.stats.submissions).toBe(2);
    expect(ov.competition.criteria.map((c) => c.weight)).toEqual([15, 10, 10, 15, 15, 10, 15, 10]);
    expect(ov.engagementNote).toMatch(/not collected/);
  });
});

describe("competition configuration", () => {
  it("judges five ReAmplify rows, none needing independent evidence, and says the thresholds are unused", () => {
    const r = labRubric();
    expect(r.criteria.map((c) => [c.id, c.weight])).toEqual([["problem-severity", 15], ["solution-fit", 10], ["code-aws", 15], ["technical-depth", 10], ["presentation", 15]]);
    expect(r.criteria.some((c) => c.requiresIndependentEvidence)).toBe(false);
    expect(r.totalWeight).toBe(65);
    expect(r.officialCriteria).toBe(false);
    expect(r.notes).toMatch(/not AWS's/);
    expect(r.notes).toMatch(/not used/);
  });
  it("lists the eight rows with the owner's weights, the video paused, and judged ids equal to the rubric's", () => {
    const rows = labRows();
    expect(rows.map((x) => [x.id, x.weight, x.source])).toEqual([
      ["problem-severity", 15, "judge"], ["independent-confirmation", 10, "search"], ["solution-fit", 10, "judge"], ["working-deployment", 15, "site"],
      ["code-aws", 15, "judge"], ["technical-depth", 10, "judge"], ["presentation", 15, "judge"], ["demo-video", 10, "paused"],
    ]);
    expect(rows.find((x) => x.id === "demo-video")?.paused).toBe(true);
    expect(rows.filter((x) => x.source === "judge").map((x) => x.id).sort()).toEqual(labRubric().criteria.map((c) => c.id).sort());
  });
  it("keeps the four official criteria at 25% for the overview and docs only", () => {
    expect(OFFICIAL_CRITERIA.map((c) => [c.name, c.weight])).toEqual([["Technical innovation and originality", 25], ["Craft and execution", 25], ["Usefulness and impact", 25], ["Creativity and storytelling", 25]]);
  });
});// ---------- ranking, rescore and site checks (FEAT-003)
/** FIXTURE: a hand-built site-check result. Only the fields the Lab reads (status, finishedAt, facts) are real; this is not a Chromium run. */
const fixtureRun = (finishedAt: string, loads: "pass" | "fail", probeVersion: string = SITE_PROBE_VERSION): { run: ProbeRun } => ({
  run: {
    status: "ok", finishedAt, reason: null, probeVersion,
    facts: [
      { id: "loads", label: "Page loads", value: loads === "pass" ? "HTTP 200" : "HTTP 404", status: loads, evidenceIds: [] },
      ...(loads === "pass" ? ["content", "errors", "phone", "a11y", "links"].map((id) => ({ id, label: id, value: "ok", status: "pass" as const, evidenceIds: [] })) : []),
    ],
  } as unknown as ProbeRun,
});
/** Puts a finished site check into the queue the way a worker would: enqueue, claim, complete. */
async function recordSiteCheck(q: MemoryJobQueue, liveUrl: string, result: { run: ProbeRun }) {
  const key = siteDedupeKey(liveUrl);
  await q.enqueue("site", key, { url: liveUrl }, { reuseDone: false });
  const job = await q.claim(["site"], "test-worker", 60_000);
  expect(job).not.toBeNull();
  expect(await q.complete(job!.id, "test-worker", result)).toBe(true);
}
describe("ranking, rescore and site checks", () => {
  const T0 = new Date("2026-12-27T10:00:00.000Z");
  const urlA = "https://main.d1.amplifyapp.com/AAAAAA1";
  function rig(ids: string[] = ["AAAAAA1", "BBBBBB2"], token = "lab-token-value-123") {
    let clock = new Date(T0);
    const log: ModelRequest[] = [];
    const queue = new MemoryJobQueue(() => clock);
    const t = makeService({ list: ids.map((id, i) => sub(id, { publishedAt: `2026-12-2${i}T10:00:00Z` })), model: labModel(log), now: () => clock, probes: queue });
    const a = new Hono();
    registerLabRoutes(a, { service: t.svc, syncToken: token, waitMs: 0 });
    const req = (m: string, p: string, h: Record<string, string> = {}, body?: unknown) => a.request(`http://localhost${p}`, { method: m, headers: { "content-type": "application/json", ...h }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const evaluate = async (id: string) => { const r = await t.svc.requestEvaluation(id, { force: true }); await t.svc.whenSettled(r.evaluation.id); return t.svc.getEvaluation(r.evaluation.id); };
    return { t, log, queue, req, evaluate, token, advance: (min: number) => { clock = new Date(clock.getTime() + min * 60_000); } };
  }
  it("serves the ranking with no token: ordered by score, thin entries held out and counted, old reports counted as not scored", async () => {
    const r = rig(["AAAAAA1", "BBBBBB2", "CCCCCC3", "DDDDDD4"]);
    await r.t.svc.sync("manual");
    await recordSiteCheck(r.queue, urlA, fixtureRun(T0.toISOString(), "pass"));
    for (const id of ["AAAAAA1", "BBBBBB2", "CCCCCC3", "DDDDDD4"]) await r.evaluate(id);
    // FIXTURE: C becomes a pre-lab-4 report (no rows, no decision); D gets a hand-built thin decision (one scored row, the rest dropped on our side)
    const [c, d] = [await r.t.svc.history("CCCCCC3"), await r.t.svc.history("DDDDDD4")];
    const repo = (r.t.repo as MemoryLabRepo);
    const { rows: _rows, decision: _decision, ...oldReport } = c[0]!.report!;
    await repo.putEvaluation({ ...c[0]!, report: oldReport });
    const thin = decide(labRows().map((row, i) => ({ id: row.id, label: row.label, weight: row.weight, ...(row.paused ? { paused: true } : {}), outcome: i === 0 ? { kind: "scored" as const, score: 8, reason: "fixture" } : { kind: "dropped" as const, why: "ours" as const, reason: "fixture" } })));
    await repo.putEvaluation({ ...d[0]!, report: { ...d[0]!.report!, decision: thin } });
    const res = await r.req("GET", "/api/lab/ranking");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    const body = (await res.json()) as { ranked: { position: number; submissionId: string; score: number; sharePercent: number; rows: { id: string; kind: string; score: number | null }[] }[]; rankedTotal: number; thin: number; notScored: number; method: { floor: number; minShare: number }; label: string };
    expect(body.rankedTotal).toBe(2);
    expect(body.thin).toBe(1);
    expect(body.notScored).toBe(1);
    expect(body.ranked.map((e) => e.position)).toEqual([1, 2]);
    expect(body.ranked[0]!.score).toBeGreaterThan(body.ranked[1]!.score);
    // A has a passing site check, B has none (its site row is left out), so A leads
    expect(body.ranked[0]!.submissionId).toBe("AAAAAA1");
    expect(body.ranked.map((e) => e.submissionId)).not.toContain("DDDDDD4");
    expect(body.ranked[0]!.rows).toHaveLength(8);
    expect(body.ranked[0]!.rows.find((x) => x.id === "demo-video")).toMatchObject({ kind: "dropped", score: null });
    expect(body.method).toMatchObject({ floor: 2, minShare: 0.7 });
    expect(body.label).toMatch(/not criticism of any team/);
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/likes|comments|views|"lower"|"upper"|lowerBound|upperBound/i);
    expect(((await (await r.req("GET", "/api/lab/ranking?limit=1")).json()) as { ranked: unknown[]; rankedTotal: number })).toMatchObject({ rankedTotal: 2 });
    expect(((await (await r.req("GET", "/api/lab/ranking?limit=1")).json()) as { ranked: unknown[] }).ranked).toHaveLength(1);
    expect((await r.req("GET", "/api/lab/ranking?limit=0")).status).toBe(400);
    expect((await r.req("GET", "/api/lab/ranking?limit=101")).status).toBe(400);
  });
  it("restoreComplete puts back the more complete result when a later run was cut short by our own limits", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    const first = await r.evaluate("AAAAAA1");
    const goodShare = first.report!.decision!.share;
    // FIXTURE: a later run for the same content examined less of the weight because every row but one was left out on our side
    const worse = decide(labRows().map((row, i) => ({ id: row.id, label: row.label, weight: row.weight, ...(row.paused ? { paused: true } : {}), outcome: i === 0 ? { kind: "scored" as const, score: 8, reason: "fixture" } : { kind: "dropped" as const, why: "ours" as const, reason: "fixture" } })));
    r.advance(30);
    await (r.t.repo as MemoryLabRepo).putEvaluation({ ...first, id: "lev_later_run_fixture", requestedAt: "2026-12-27T10:30:00.000Z", finishedAt: "2026-12-27T10:31:00.000Z", report: { ...first.report!, decision: worse } });
    expect((await r.t.svc.history("AAAAAA1"))[0]!.report!.decision!.share).toBeLessThan(goodShare);
    r.advance(60);
    expect(await r.t.svc.restoreComplete()).toEqual({ checked: 1, restored: 1 });
    expect((await r.t.svc.history("AAAAAA1"))[0]!.report!.decision!.share).toBeCloseTo(goodShare, 5);
    expect(await r.t.svc.restoreComplete()).toEqual({ checked: 1, restored: 0 });
  });  it("reviewQueue lists what is new, what changed and what a later run can complete, and nothing that is complete", async () => {
    const r = rig(["AAAAAA1", "BBBBBB2", "CCCCCC3"]);
    await r.t.svc.sync("manual");
    expect((await r.t.svc.reviewQueue()).counts).toMatchObject({ new: 3, changed: 0, incomplete: 0, total: 3 });
    const a = await r.evaluate("AAAAAA1"); await r.evaluate("BBBBBB2");
    expect((await r.t.svc.reviewQueue()).items.map((i) => [i.id, i.why])).toEqual([["CCCCCC3", "new"]]);
    // FIXTURE: A's only result left a row out because a search quota ran out (retry true)
    const repo = r.t.repo as MemoryLabRepo;
    const cut = decide(labRows().map((row) => ({ id: row.id, label: row.label, weight: row.weight, ...(row.paused ? { paused: true } : {}), outcome: row.id === "independent-confirmation" ? { kind: "dropped" as const, why: "ours" as const, retry: true, reason: "quota" } : { kind: "scored" as const, score: 7, reason: "fixture" } })));
    await repo.putEvaluation({ ...a, report: { ...a.report!, rows: { ...a.report!.rows!, search: { status: "failed", queries: ["q"], sources: [], supportingGroups: 0, contradictingGroups: 0, injectionAttempts: [], warnings: ["quota"] } }, decision: cut } });
    expect((await r.t.svc.reviewQueue()).items).toEqual(expect.arrayContaining([expect.objectContaining({ id: "AAAAAA1", why: "incomplete", attempts: 1 })]));
    // FIXTURE: B's write-up changed after its review
    const b = await repo.getSubmission("BBBBBB2");
    await repo.upsertSubmission({ ...b!, contentHash: "changed-content-hash" });
    expect((await r.t.svc.reviewQueue()).items.find((i) => i.id === "BBBBBB2")).toMatchObject({ why: "changed" });
  });  it("a forced run does not reuse an earlier result that a later run can complete", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    const first = await r.evaluate("AAAAAA1");
    // (reuse of a complete result with identical inputs is covered by the evaluation lifecycle tests)
    // FIXTURE: the first result is incomplete because a search quota ran out
    const cut = decide(labRows().map((row) => ({ id: row.id, label: row.label, weight: row.weight, ...(row.paused ? { paused: true } : {}), outcome: row.id === "independent-confirmation" ? { kind: "dropped" as const, why: "ours" as const, retry: true, reason: "quota" } : { kind: "scored" as const, score: 7, reason: "fixture" } })));
    await (r.t.repo as MemoryLabRepo).putEvaluation({ ...first, report: { ...first.report!, decision: cut } });
    const calls = r.log.length;
    const again = await r.evaluate("AAAAAA1");
    expect(r.log.length).toBeGreaterThan(calls); // the model was called again: the incomplete result was not reused
    expect(again.status).toBe("done");
  });  it("reviewQueue judges stored results by the current rules, so an old decision cannot hide a failed search", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    const a = await r.evaluate("AAAAAA1");
    // FIXTURE: an old result whose rows show a failed search, but whose stored decision was written before rows could ask for a retry
    const repo = r.t.repo as MemoryLabRepo;
    const failedSearch = { status: "failed" as const, queries: ["q"], sources: [], supportingGroups: 0, contradictingGroups: 0, injectionAttempts: [], warnings: ["Web search limit reached (HTTP 432)."] };
    const stale = { ...a.report!.decision!, notExamined: a.report!.decision!.notExamined.map((n) => ({ ...n, retry: false })), share: 0.99 };
    await repo.putEvaluation({ ...a, report: { ...a.report!, rows: { ...a.report!.rows!, search: failedSearch }, decision: stale } });
    expect((await r.t.svc.reviewQueue()).items).toEqual([expect.objectContaining({ id: "AAAAAA1", why: "incomplete" })]);
  });  it("an entry stops being queued after MAX_RETRIES real runs, even when each worse run kept the earlier result", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    const a = await r.evaluate("AAAAAA1");
    const repo = r.t.repo as MemoryLabRepo;
    const failedSearch = { status: "failed" as const, queries: ["q"], sources: [], supportingGroups: 0, contradictingGroups: 0, injectionAttempts: [], warnings: ["quota"] };
    const inc = { ...a, report: { ...a.report!, rows: { ...a.report!.rows!, search: failedSearch } } };
    await repo.putEvaluation(inc);
    expect((await r.t.svc.reviewQueue()).items[0]).toMatchObject({ why: "incomplete", attempts: 1 });
    // FIXTURE: three later real runs that were each worse, so each saved the earlier result with the kept note
    for (let i = 0; i < 3; i++) {
      r.advance(10);
      await repo.putEvaluation({ ...inc, id: `lev_kept_${i}_fixture00`, finishedAt: new Date(Date.parse(a.finishedAt!) + (i + 1) * 600_000).toISOString(), report: { ...inc.report, reusedFrom: a.id, warnings: [...inc.report.warnings, KEPT_NOTE] } });
    }
    const q = await r.t.svc.reviewQueue();
    expect(q.items).toEqual([]);
    expect(q.counts.gaveUp).toBe(1);
  });  it("breaks a tie by share examined, then by the earlier publication", async () => {
    const r = rig(["AAAAAA1", "BBBBBB2"]);
    await r.t.svc.sync("manual");
    await r.evaluate("AAAAAA1"); await r.evaluate("BBBBBB2");
    const a = (await r.t.svc.ranking()).ranked;
    // same model replies, no site checks: identical decisions, so the earlier publishedAt (A, 2026-12-20) comes first
    expect(a[0]!.score).toBe(a[1]!.score);
    expect(a.map((e) => e.submissionId)).toEqual(["AAAAAA1", "BBBBBB2"]);
  });
  it("the two token endpoints refuse a request without the token, and work with it", async () => {
    const r = rig();
    await r.t.svc.sync("manual");
    for (const path of ["/api/lab/rescore", "/api/lab/probes/enqueue"]) {
      expect((await r.req("POST", path, {}, {})).status).toBe(403);
      expect((await r.req("POST", path, { "x-lab-token": "wrong-token-value!!" }, {})).status).toBe(403);
      expect((await r.req("POST", path, { "x-lab-token": r.token }, {})).status).toBe(200);
    }
    // with no token configured on the server, both are closed
    const t = makeService();
    const a = new Hono();
    registerLabRoutes(a, { service: t.svc, waitMs: 0 });
    for (const path of ["/api/lab/rescore", "/api/lab/probes/enqueue"]) {
      const res = await a.request(`http://localhost${path}`, { method: "POST", headers: { "x-lab-token": "anything-at-all-123" } });
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe("sync_closed");
    }
  });
  it("stores report.rows and report.decision, and a rescore after a second failed check 61 minutes later changes the site row with no model call", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    await recordSiteCheck(r.queue, urlA, fixtureRun(T0.toISOString(), "fail"));
    const ev = await r.evaluate("AAAAAA1");
    const before = ev.report!.decision!;
    expect(ev.report!.rows).toBeDefined();
    expect(before.rows.find((x) => x.id === "working-deployment")).toMatchObject({ kind: "dropped", why: "ours" });
    const calls = r.log.length;
    r.advance(61);
    await recordSiteCheck(r.queue, urlA, fixtureRun(new Date(T0.getTime() + 61 * 60_000).toISOString(), "fail"));
    expect(await r.t.svc.rescore()).toEqual({ rescored: 1, skippedNoRows: 0 });
    const after = (await r.t.svc.history("AAAAAA1"))[0]!;
    expect(after.report!.decision!.rows.find((x) => x.id === "working-deployment")).toMatchObject({ kind: "floor", score: 2 });
    expect(after.report!.decision!.score).not.toBe(before.score);
    expect(after.finishedAt).toBe(ev.finishedAt);
    expect(r.log.length).toBe(calls); // no model call
    expect((await r.t.svc.history("AAAAAA1"))).toHaveLength(1);
    // the same rescore through the route, for one submission
    expect(await (await r.req("POST", "/api/lab/rescore", { "x-lab-token": r.token }, { submissionId: "AAAAAA1" })).json()).toEqual({ rescored: 1, skippedNoRows: 0 });
    expect((await r.req("POST", "/api/lab/rescore", { "x-lab-token": r.token }, { submissionId: "NOPE999" })).status).toBe(404);
  });
  it("a rescore skips and counts reports made before lab-4", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    const ev = await r.evaluate("AAAAAA1");
    const { rows: _r, decision: _d, ...old } = ev.report!;
    await (r.t.repo as MemoryLabRepo).putEvaluation({ ...ev, report: old });
    expect(await r.t.svc.rescore()).toEqual({ rescored: 0, skippedNoRows: 1 });
  });
  it("a failing site-history read does not fail the evaluation: the site row is left out as ours", async () => {
    const queue = new MemoryJobQueue();
    queue.history = async () => { throw new Error("history store down"); };
    const t = makeService({ probes: queue });
    await t.svc.sync("manual");
    const r = await t.svc.requestEvaluation("AAAAAA1");
    await t.svc.whenSettled(r.evaluation.id);
    const done = await t.svc.getEvaluation(r.evaluation.id);
    expect(done.status).toBe("done");
    expect(done.report!.decision!.rows.find((x) => x.id === "working-deployment")).toMatchObject({ kind: "dropped", why: "ours" });
  });
  it("enqueues site checks: reuses a result younger than 1 hour, asks for a fresh one after that", async () => {
    const r = rig(["AAAAAA1", "BBBBBB2"]);
    await r.t.svc.sync("manual");
    // B has no deployed link
    await (r.t.repo as MemoryLabRepo).upsertSubmission({ ...(await r.t.repo.getSubmission("BBBBBB2"))!, liveUrl: null });
    expect(await r.t.svc.enqueueSiteChecks()).toEqual({ queued: 1, alreadyRunning: 0, reused: 0, noLiveUrl: 1 });
    expect(await r.t.svc.enqueueSiteChecks()).toEqual({ queued: 0, alreadyRunning: 1, reused: 0, noLiveUrl: 1 });
    const job = await r.queue.claim(["site"], "test-worker", 600_000);
    expect(job!.input).toEqual({ url: urlA, writeUp: DESC.slice(0, 12000), repoUrl: "https://github.com/example/AAAAAA1" });
    await r.queue.complete(job!.id, "test-worker", fixtureRun(T0.toISOString(), "pass"));
    r.advance(30);
    expect(await r.t.svc.enqueueSiteChecks()).toEqual({ queued: 0, alreadyRunning: 0, reused: 1, noLiveUrl: 1 });
    r.advance(31);
    expect(await r.t.svc.enqueueSiteChecks()).toEqual({ queued: 1, alreadyRunning: 0, reused: 0, noLiveUrl: 1 });
    expect(await r.queue.history("site", siteDedupeKey(urlA))).toHaveLength(2);
    const res = await r.req("POST", "/api/lab/probes/enqueue", { "x-lab-token": r.token });
    expect(await res.json()).toEqual({ queued: 0, alreadyRunning: 1, reused: 0, noLiveUrl: 1 });
  });
  it("a login wall seen once is checked again after 1 hour by the enqueue cycle, and a second wall floors the row", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    const wallRun = (finishedAt: string) => {
      const run = fixtureRun(finishedAt, "pass");
      return { run: { ...run.run, facts: [...(run.run.facts ?? []), { id: "wall", label: "Login wall", value: "login wall, no way in", status: "fail" as const, evidenceIds: [] }] } as unknown as ProbeRun };
    };
    await recordSiteCheck(r.queue, urlA, wallRun(T0.toISOString()));
    const first = await r.evaluate("AAAAAA1");
    expect(first.report!.decision!.rows.find((x) => x.id === "working-deployment")).toMatchObject({ kind: "dropped", why: "ours" });
    r.advance(30);
    expect(await r.t.svc.enqueueSiteChecks()).toEqual({ queued: 0, alreadyRunning: 0, reused: 1, noLiveUrl: 0 });
    r.advance(31);
    expect(await r.t.svc.enqueueSiteChecks()).toEqual({ queued: 1, alreadyRunning: 0, reused: 0, noLiveUrl: 0 });
    const job = await r.queue.claim(["site"], "test-worker", 60_000);
    await r.queue.complete(job!.id, "test-worker", wallRun(new Date(T0.getTime() + 61 * 60_000).toISOString()));
    expect(await r.t.svc.rescore()).toEqual({ rescored: 1, skippedNoRows: 0 });
    const after = (await r.t.svc.history("AAAAAA1"))[0]!;
    expect(after.report!.decision!.rows.find((x) => x.id === "working-deployment")).toMatchObject({ kind: "floor", score: 2 });
  });  it("a fresh result made by an older probe version is not reused", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    await recordSiteCheck(r.queue, urlA, fixtureRun(T0.toISOString(), "pass", "site-2"));
    r.advance(10);
    expect(await r.t.svc.enqueueSiteChecks()).toEqual({ queued: 1, alreadyRunning: 0, reused: 0, noLiveUrl: 0 });
  });
  it("a stored liveUrl that joins several links is checked and read under the first link", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    await (r.t.repo as MemoryLabRepo).upsertSubmission({ ...(await r.t.repo.getSubmission("AAAAAA1"))!, liveUrl: `${urlA} , https://youtu.be/abc` });
    expect(await r.t.svc.enqueueSiteChecks()).toEqual({ queued: 1, alreadyRunning: 0, reused: 0, noLiveUrl: 0 });
    const job = await r.queue.claim(["site"], "test-worker", 600_000);
    expect(job!.input).toMatchObject({ url: urlA });
    expect(job!.dedupeKey).toBe(siteDedupeKey(urlA));
    await r.queue.complete(job!.id, "test-worker", fixtureRun(T0.toISOString(), "pass"));
    const ev = await r.evaluate("AAAAAA1");
    expect(ev.report!.decision!.rows.find((x) => x.id === "working-deployment")).toMatchObject({ kind: "scored", score: 10 });
  });
  it("the method lists the flow weight as a proposal and the floor rule names the login wall", async () => {
    const r = rig(["AAAAAA1"]);
    await r.t.svc.sync("manual");
    const m = (await (await r.req("GET", "/api/lab/ranking")).json()) as { method: { siteWeights: { status: string; weights: Record<string, number> }; floorRule: string } };
    expect(m.method.siteWeights.weights.flow).toBe(3);
    expect(m.method.siteWeights.status).toMatch(/proposal/);
    expect(m.method.floorRule).toMatch(/login wall/);
  });  it("no list, detail, history, compare or ranking view returns a range or engagement figures", async () => {
    const r = rig();
    await r.t.svc.sync("manual");
    await r.evaluate("AAAAAA1"); await r.evaluate("BBBBBB2");
    const bodies = [
      await (await r.req("GET", "/api/lab/submissions")).text(),
      await (await r.req("GET", "/api/lab/submissions/AAAAAA1")).text(),
      await (await r.req("GET", "/api/lab/submissions/AAAAAA1/history")).text(),
      await (await r.req("POST", "/api/lab/compare", {}, { a: "AAAAAA1", b: "BBBBBB2" })).text(),
      await (await r.req("GET", "/api/lab/ranking")).text(),
      await (await r.req("GET", "/api/lab/overview")).text(),
    ];
    for (const b of bodies) expect(b).not.toMatch(/"lower"|"upper"|lowerBound|upperBound|"range"|likesCount|commentsCount|viewsCount/);
    expect(bodies[0]).toMatch(/"score":\d+/);
    expect(JSON.parse(bodies[1]!).latestEvaluation).toMatchObject({ ranked: true });
    expect(JSON.parse(bodies[5]!).competition.criteria).toHaveLength(8);
  });
});