import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z, ZodError } from "zod";
import {
  ZECODE_PROBLEM_DISCOVERY_RUBRIC,
  InvalidRubricError,
  RubricEvaluationError,
  STAGE_CRITERIA_SUGGESTIONS,
  STAGE_PRESETS,
  STAGES,
  isFinal,
  openAppeal,
  parseRubric,
  recordHumanDecision,
  rubricHash,
  sha256Hex,
  type DecisionRecord,
  type ProblemRecord,
  type Rubric,
} from "@reamplify/core";
import { BudgetedModel, sourceFromRaw, type ModelPort, type SourceDocument, type WebSearchPort } from "@reamplify/agents";
import { FORMATS, Corpus, SourceError, fetchCrossref, fetchPublicPage, groupDuplicates, importFile, normalizeRecords, publicationKeywords, userIdeaRecord, type CrossrefLookup, type MappingProfile, type RawRecord } from "@reamplify/ingest";
import { investigateFromLibrary, investigateProblem, type Dossier } from "@reamplify/agents";
import { independentOnly } from "./lab/libraryItems.js";
import { LIBRARY_ORG, TOPICS, collect, contribute, corpusItemToRecord, planForTopics, toReusable, topicMatch, type CollectKeys, type CorpusIndex, type LibraryTopic } from "./library.js";
import { timingSafeEqual } from "node:crypto";
import sampleDossier from "./samples/sample-dossier.json";
import { SAMPLE_CLAIMS, SAMPLE_PROBLEM, SAMPLE_REPOSITORY, SAMPLE_SOLUTION, sampleCompetition, sampleRound, sampleSubmission } from "./sample-evaluation.js";
import { evaluateSubmission, type RepoHandle } from "./evaluate.js";
import { csrfGuard, securityHeaders } from "./security.js";
import type { Store } from "./store.js";
import { registerLabRoutes, type LabRouteDeps } from "./lab/routes.js";
import { registerProbeRoutes, type ProbeRouteDeps } from "./probes/routes.js";
import { registerAdminRoutes, type AdminRouteDeps } from "./probes/adminRoutes.js";
import { CompetitionSchema, RoundSchema, SubmissionInputSchema, type Competition, type Evaluation, type Round, type Submission } from "./types.js";

export interface AppDeps {
  store: Store;
  /** Null when no model is configured. Routes that need one answer 503 with a clear message. */
  model: ModelPort | null;
  /** Local mode has no sign-in. Replace with an authenticated resolver when the Amplify backend is connected. */
  resolveOrg?: (c: Context) => string;
  fetchPage?: (url: string) => Promise<RawRecord>;
  /** Related-publication lookup (Crossref). Defaults to the public Crossref API. Results are leads, never evidence. */
  fetchPublications?: (query: string) => Promise<CrossrefLookup>;
  /** Web search provider. Null or absent means not configured. Used only when a request asks for it, because the query leaves this machine. */
  search?: WebSearchPort | null;
  /** Shown in the UI, for example "tavily (keyed)". */
  searchLabel?: string;
  repoProvider?: (url: string) => Promise<RepoHandle>;
  /** Hosts allowed in the Host and Origin headers. Guards a local server against DNS-rebinding. Set to null to disable. */
  allowedHosts?: string[] | null;
  now?: () => Date;
  maxModelCallsPerRun?: number;
  /** Require the workspace header on every request that changes data (the cross-site request guard). On by default. Tests may turn it off. */
  csrf?: boolean;
  /** The shared library of collected public posts. When absent, the library routes answer with empty results. */
  corpus?: CorpusIndex;
  /** Secret that allows POST /api/library/collect. When absent, collecting over HTTP is closed. */
  collectToken?: string;
  collectKeys?: CollectKeys;
  /** Reported by /api/health so a visitor is not told a hosted service is a local one. */
  mode?: "local" | "hosted";
  /** Counts one demo run against its limits. Returns a refusal to send, or null to go ahead. Called only for a new run, never for a repeat. */
  limitDemo?: (c: Context, kind: "investigate" | "evaluate") => Promise<{ error: string; code: string } | null>;
  /** How long a demo request waits for its result before answering 202 with a job to poll. */
  jobWaitMs?: number;
  /** The check workers' API (/api/probes/*), token protected. Exists only when this is set. */
  probes?: ProbeRouteDeps;
  /** The operator's controls for the workers' secrets (/api/admin/*), operator token protected. */
  admin?: AdminRouteDeps;
  /** The Live Evaluation Lab. Its routes (/api/lab/*) exist only when this is set. */
  lab?: LabRouteDeps;
}

class HttpError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409 | 422 | 429 | 503, message: string) {
    super(message);
  }
}

const MappingProfileSchema = z.object({
  id: z.string().min(1),
  sourceName: z.string().min(1),
  format: z.enum(FORMATS),
  jsonPath: z.string().optional(),
  titleField: z.string().optional(),
  statementFields: z.array(z.string().min(1)).min(1),
  urlField: z.string().optional(),
  tagFields: z.array(z.string()).optional(),
});

const ImportBodySchema = z.object({
  fileName: z.string().min(1).max(200),
  content: z.string().min(1).max(5_000_000),
  format: z.enum(FORMATS),
  sourceName: z.string().min(1).max(200),
  licenseNote: z.string().max(500).optional(),
  recordKind: z.enum(["documented_observation", "hypothesis"]).default("documented_observation"),
  profile: MappingProfileSchema.optional(),
});

const InvestigateBodySchema = z.object({
  rubricId: z.string().optional(),
  rubricVersion: z.number().int().positive().optional(),
  urls: z.array(z.string().max(2000)).max(5).default([]),
  /** Search the web for extra sources. Sends the problem text to the search provider, so it is off unless asked for. */
  webSearch: z.boolean().default(false),
  /** Reuse the public evidence of an earlier, similar investigation from the shared library instead of searching again. */
  reuseTopicId: z.string().regex(/^top_[a-f0-9]{16}$/).optional(),
});

const HumanDecisionSchema = z.object({
  decidedBy: z.string().trim().min(1).max(200),
  decision: z.enum(["advance", "decline", "hold"]),
  reason: z.string().trim().min(1).max(4000),
});

const AppealSchema = z.object({ openedBy: z.string().trim().min(1).max(200), grounds: z.string().trim().min(1).max(4000) });

const C = { problems: "problems", imports: "imports", rubrics: "rubrics", dossiers: "dossiers", competitions: "competitions", rounds: "rounds", submissions: "submissions", evaluations: "evaluations", decisions: "decisions", settings: "settings", publications: "publications" } as const;

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  const now = () => (deps.now ?? (() => new Date()))();
  const org = (c: Context) => (deps.resolveOrg ? deps.resolveOrg(c) : "local");
  const allowed = deps.allowedHosts === undefined ? ["localhost", "127.0.0.1", "[::1]"] : deps.allowedHosts;
  let running = 0;

  // Local servers can be reached from a web page the user visits (DNS rebinding). Refuse unknown Host and Origin headers.
  app.use("*", async (c, next) => {
    if (allowed) {
      let rawHost = c.req.header("host");
      if (!rawHost) {
        try {
          rawHost = new URL(c.req.url).host;
        } catch {
          rawHost = "";
        }
      }
      const host = rawHost.replace(/:\d+$/, "");
      if (!allowed.includes(host)) return c.json({ error: "Host not allowed." }, 403);
      const origin = c.req.header("origin");
      if (origin) {
        try {
          const oh = new URL(origin).hostname.replace(/^\[|\]$/g, "");
          if (!allowed.map((a) => a.replace(/^\[|\]$/g, "")).includes(oh)) return c.json({ error: "Origin not allowed." }, 403);
        } catch {
          return c.json({ error: "Origin not allowed." }, 403);
        }
      }
    }
    await next();
  });
  app.use("*", securityHeaders());
  if (deps.csrf !== false) app.use("/api/*", csrfGuard());
  app.use("/api/*", bodyLimit({ maxSize: 6 * 1024 * 1024, onError: (c) => c.json({ error: "Request body too large." }, 413) }));
  if (deps.lab) registerLabRoutes(app, deps.lab);
  if (deps.probes) registerProbeRoutes(app, deps.probes);
  if (deps.admin) registerAdminRoutes(app, deps.admin);

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
    if (err instanceof ZodError) return c.json({ error: "Invalid request.", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
    if (err instanceof InvalidRubricError) return c.json({ error: err.message }, 400);
    if (err instanceof RubricEvaluationError) return c.json({ error: err.message }, 422);
    if (err instanceof SyntaxError) return c.json({ error: "Body is not valid JSON." }, 400);
    console.error("Unhandled error:", err);
    const msg = err instanceof Error ? err.message : String(err);
    // Name the kind of failure without leaking internals, and say whether a retry is worth it.
    const kind = /All models failed|AllModelsFailed|not authorized to perform: bedrock/i.test(msg) ? { code: "model_unavailable", error: "The language model did not answer. Nothing was stored. Retry in a minute." }
      : /All research agents failed/i.test(msg) ? { code: "agents_failed", error: "Every research agent failed, usually because the model did not answer. Nothing was stored. Retry in a minute." }
      : /ECONN|ETIMEDOUT|53300|connect|database|pool/i.test(msg) ? { code: "storage_unavailable", error: "The database did not answer, which can happen while it wakes up. Retry in a few seconds." }
      : { code: "internal_error", error: "Something failed on the server. Nothing was stored. Retry once, and if it fails again the problem is ours." };
    return c.json({ ...kind, retryable: true }, 500);
  });

  const body = async <S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> => schema.parse(await c.req.json());
  const requireModel = (): ModelPort => {
    if (!deps.model) throw new HttpError(503, "No model is configured. Set AWS credentials with Bedrock access (see docs/PENDING.md).");
    return deps.model;
  };
  /**
   * Demo runs: the work starts at once and is recorded as a job. If it finishes within the wait budget the answer is the result itself (200),
   * so the simplest client needs one request. Otherwise the answer is 202 with a job id to poll, well before the hosting service's 60-second cutoff,
   * and the work carries on and saves its result. A job still running long after its start is reported as lost, not as running forever.
   */
  const JOBS_ORG = "jobs";
  // 20 seconds: a first request after a quiet spell was once cut off by the hosting service at about 25 seconds, so answer well before that.
  const JOB_WAIT_MS = deps.jobWaitMs ?? 20_000;
  /** The public address of this service. Behind the hosting proxy the request URL says http, so trust the forwarded protocol and host. */
  const publicOrigin = (c: Context) => {
    const host = c.req.header("x-forwarded-host") ?? c.req.header("host") ?? new URL(c.req.url).host;
    const proto = c.req.header("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
    return `${proto.split(",")[0]?.trim()}://${host}`;
  };
  const JOB_LOST_MS = 4 * 60_000;
  type Job = { id: string; kind: "investigate" | "evaluate"; status: "running" | "done" | "failed"; startedAt: string; finishedAt?: string; result?: unknown; error?: { code: string; error: string } };
  /** Answers for an existing job: the result when done, 202 while running. Used when the same request is sent again. */
  function jobReply(c: Context, job: Job) {
    const statusUrl = `${publicOrigin(c)}/api/demo/jobs/${job.id}`;
    if (job.status === "done") return c.json({ jobId: job.id, status: "done", statusUrl, repeated: true, ...(job.result as object) });
    c.header("retry-after", "10");
    return c.json({ jobId: job.id, status: "running", statusUrl, retryAfterSeconds: 10, repeated: true, message: `The same request is already running. GET ${statusUrl} every 10 seconds until status is done or failed.` }, 202);
  }
  async function runAsJob(c: Context, kind: Job["kind"], work: () => Promise<unknown>, input: unknown = null) {
    // The same request sent again within 10 minutes (a client retrying after a timeout) gets the job already started, not a second run.
    const caller = (c.req.header("x-forwarded-for") ?? "local").split(",")[0]?.trim() ?? "local";
    const key = `key_${(await sha256Hex(`${kind}|${caller}|${JSON.stringify(input)}`)).slice(0, 24)}`;
    const prior = await deps.store.get<{ jobId: string; at: number }>(JOBS_ORG, "demo-keys", key);
    if (prior && Date.now() - prior.at < 10 * 60_000) {
      const existing = await deps.store.get<Job>(JOBS_ORG, "demo", prior.jobId);
      const lost = existing?.status === "running" && Date.now() - new Date(existing.startedAt).getTime() > JOB_LOST_MS;
      if (existing && existing.status !== "failed" && !lost) return jobReply(c, existing);
    }
    const refused = deps.limitDemo ? await deps.limitDemo(c, kind) : null;
    if (refused) return c.json({ ...refused, retryable: false }, 429);
    const id = `job_${(await sha256Hex(`${kind}|${Date.now()}|${Math.random()}`)).slice(0, 20)}`;
    const job: Job = { id, kind, status: "running", startedAt: new Date().toISOString() };
    await deps.store.put(JOBS_ORG, "demo", id, job);
    await deps.store.put(JOBS_ORG, "demo-keys", key, { jobId: id, at: Date.now() });
    console.log(JSON.stringify({ event: "demo_job_started", kind, jobId: id }));
    const statusUrl = `${publicOrigin(c)}/api/demo/jobs/${id}`;
    const finished = work().then(
      async (result) => { const done: Job = { ...job, status: "done", finishedAt: new Date().toISOString(), result }; await deps.store.put(JOBS_ORG, "demo", id, done).catch(() => undefined); console.log(JSON.stringify({ event: "demo_job_done", kind, jobId: id, ms: Date.now() - new Date(job.startedAt).getTime() })); return done; },
      async (e: unknown) => {
        const http = e instanceof HttpError ? { code: e.status === 429 ? "busy" : "rejected", error: e.message } : null;
        const failed: Job = { ...job, status: "failed", finishedAt: new Date().toISOString(), error: http ?? { code: "run_failed", error: `The run failed: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}. Nothing was stored. Retry in a minute.` } };
        await deps.store.put(JOBS_ORG, "demo", id, failed).catch(() => undefined);
        if (e instanceof HttpError && e.status === 429) throw e;
        return failed;
      },
    );
    const timer = new Promise<"waiting">((res) => setTimeout(() => res("waiting"), JOB_WAIT_MS));
    const first = await Promise.race([finished, timer]);
    if (first === "waiting") {
      c.header("retry-after", "10");
      return c.json({ jobId: id, status: "running", statusUrl, retryAfterSeconds: 10, message: `Still running after ${Math.round(JOB_WAIT_MS / 1000)} seconds. GET ${statusUrl} every 10 seconds until status is done or failed.` }, 202);
    }
    if (first.status === "failed") return c.json({ jobId: id, status: "failed", statusUrl, ...first.error, retryable: true }, first.error?.code === "busy" ? 429 : 500);
    return c.json({ jobId: id, status: "done", statusUrl, ...(first.result as object) });
  }
  app.get("/api/demo/jobs/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^job_[a-f0-9]{20}$/.test(id)) throw new HttpError(404, "No such job.");
    const job = await deps.store.get<Job>(JOBS_ORG, "demo", id);
    if (!job) throw new HttpError(404, "No such job. Jobs are kept for a while and then removed.");
    if (job.status === "running" && Date.now() - new Date(job.startedAt).getTime() > JOB_LOST_MS) {
      return c.json({ jobId: id, kind: job.kind, status: "lost", startedAt: job.startedAt, error: "The run did not report back within 4 minutes, so it was probably stopped by the hosting service. Start a new run.", retryable: true });
    }
    return c.json({ jobId: id, kind: job.kind, status: job.status, startedAt: job.startedAt, ...(job.finishedAt ? { finishedAt: job.finishedAt } : {}), ...(job.error ? job.error : {}), ...(job.result ? (job.result as object) : {}) });
  });
  const guard = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (running >= 2) throw new HttpError(429, "Too many evaluations are running. Try again shortly.");
    running++;
    try {
      return await fn();
    } finally {
      running--;
    }
  };

  async function seedRubric(orgId: string) {
    const key = `${ZECODE_PROBLEM_DISCOVERY_RUBRIC.id}@${ZECODE_PROBLEM_DISCOVERY_RUBRIC.version}`;
    if (!(await deps.store.get(orgId, C.rubrics, key))) await deps.store.put(orgId, C.rubrics, key, ZECODE_PROBLEM_DISCOVERY_RUBRIC);
  }
  async function loadRubric(orgId: string, id: string, version?: number): Promise<Rubric> {
    await seedRubric(orgId);
    const all = (await deps.store.list<Rubric>(orgId, C.rubrics)).filter((r) => r.id === id);
    if (all.length === 0) throw new HttpError(404, `Rubric '${id}' not found.`);
    const pick = version ? all.find((r) => r.version === version) : all.sort((a, b) => b.version - a.version)[0];
    if (!pick) throw new HttpError(404, `Rubric '${id}' version ${version} not found.`);
    return pick;
  }

  // ---------- meta ----------
  app.get("/api/health", (c) => c.json({ ok: true, mode: deps.mode ?? "local", authentication: deps.mode === "hosted" ? "none (no sign-in: each browser keeps a private workspace code)" : "none (local mode)", modelConfigured: deps.model !== null, model: deps.model?.id ?? null, webSearch: deps.search ? (deps.searchLabel ?? "configured") : "not_configured" }));
  app.get("/api/stage-presets", (c) => c.json({ stages: STAGES, presets: STAGE_PRESETS, criteriaSuggestions: STAGE_CRITERIA_SUGGESTIONS }));

  // ---------- your data: export and delete ----------
  const COLLECTION_NAMES = Object.values(C);
  app.get("/api/data/export", async (c) => {
    const orgId = org(c);
    const collections: Record<string, unknown[]> = {};
    for (const col of COLLECTION_NAMES) collections[col] = await deps.store.list(orgId, col);
    c.header("content-disposition", `attachment; filename="reamplify-export-${now().toISOString().slice(0, 10)}.json"`);
    c.header("cache-control", "no-store");
    return c.json({
      format: "reamplify-export/1",
      exportedAt: now().toISOString(),
      counts: Object.fromEntries(Object.entries(collections).map(([k, v]) => [k, v.length])),
      collections,
    });
  });
  app.delete("/api/data", async (c) => {
    const orgId = org(c);
    await body(c, z.object({ confirm: z.literal("DELETE MY DATA") }));
    const counts: Record<string, number> = {};
    for (const col of COLLECTION_NAMES) counts[col] = (await deps.store.list(orgId, col)).length;
    await deps.store.deleteAll(orgId);
    return c.json({ deleted: counts, total: Object.values(counts).reduce((a, b) => a + b, 0) });
  });

  // ---------- imports and problems ----------
  app.post("/api/imports", async (c) => {
    const orgId = org(c);
    const b = await body(c, ImportBodySchema);
    const { records, report } = await importFile({
      fileName: b.fileName, content: b.content, format: b.format, sourceName: b.sourceName,
      ...(b.licenseNote ? { licenseNote: b.licenseNote } : {}), ...(b.profile ? { profile: b.profile as MappingProfile } : {}), now: now(),
    });
    if (report.needsMapping || !report.usedProfile) return c.json({ report, stored: 0, duplicateGroups: 0 });

    const problems = await normalizeRecords(records, report.usedProfile, b.recordKind, now().toISOString());
    for (const p of problems) {
      const existing = await deps.store.get<ProblemRecord>(orgId, C.problems, p.id);
      await deps.store.put(orgId, C.problems, p.id, existing ? { ...p, createdAt: existing.createdAt } : p);
    }
    const regrouped = await groupDuplicates(await deps.store.list<ProblemRecord>(orgId, C.problems));
    for (const p of regrouped) await deps.store.put(orgId, C.problems, p.id, p);
    await deps.store.put(orgId, C.imports, `imp_${report.fileHash.slice(0, 16)}`, { ...report, importedAt: now().toISOString(), recordKind: b.recordKind, flaggedRecords: records.filter((r) => r.flags.length > 0).length });
    return c.json({
      report, stored: problems.length, flaggedRecords: records.filter((r) => r.flags.length > 0).length,
      duplicateGroups: new Set(regrouped.filter((p) => p.duplicateGroupId).map((p) => p.duplicateGroupId)).size,
    });
  });
  app.get("/api/imports", async (c) => c.json((await deps.store.list<{ importedAt: string }>(org(c), C.imports)).sort((a, b) => b.importedAt.localeCompare(a.importedAt))));

  app.get("/api/problems", async (c) => {
    const q = (c.req.query("q") ?? "").toLowerCase();
    const kind = c.req.query("kind");
    let all = await deps.store.list<ProblemRecord>(org(c), C.problems);
    if (kind === "documented_observation" || kind === "hypothesis") all = all.filter((p) => p.kind === kind);
    if (q) all = all.filter((p) => `${p.title ?? ""} ${p.statement}`.toLowerCase().includes(q));
    all.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    return c.json(all.slice(0, 500));
  });
  app.get("/api/problems/:id", async (c) => {
    const p = await deps.store.get<ProblemRecord>(org(c), C.problems, c.req.param("id"));
    if (!p) throw new HttpError(404, "Problem not found.");
    const dossiers = (await deps.store.list<Dossier & { id: string }>(org(c), C.dossiers)).filter((d) => d.problem.id === p.id).sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
    return c.json({ problem: p, dossiers: dossiers.map((d) => ({ id: d.id, generatedAt: d.generatedAt, verdict: d.result.verdict, lowerBound: d.result.lowerBound, upperBound: d.result.upperBound, coverage: d.result.coverage, rubricId: d.result.rubricId, rubricVersion: d.result.rubricVersion })) });
  });
  app.post("/api/problems", async (c) => {
    const { text } = await body(c, z.object({ text: z.string().min(3).max(5000) }));
    const p = await userIdeaRecord(text, now());
    await deps.store.put(org(c), C.problems, p.id, p);
    return c.json(p, 201);
  });
  app.delete("/api/problems/:id", async (c) => {
    if (!(await deps.store.delete(org(c), C.problems, c.req.param("id")))) throw new HttpError(404, "Problem not found.");
    return c.json({ ok: true });
  });

  // ---------- rubrics ----------
  app.get("/api/rubrics", async (c) => {
    await seedRubric(org(c));
    const all = await deps.store.list<Rubric>(org(c), C.rubrics);
    const latest = new Map<string, Rubric>();
    for (const r of all) if (!latest.has(r.id) || (latest.get(r.id) as Rubric).version < r.version) latest.set(r.id, r);
    return c.json([...latest.values()]);
  });
  app.get("/api/rubrics/:id", async (c) => {
    await seedRubric(org(c));
    const all = (await deps.store.list<Rubric>(org(c), C.rubrics)).filter((r) => r.id === c.req.param("id")).sort((a, b) => a.version - b.version);
    if (all.length === 0) throw new HttpError(404, "Rubric not found.");
    return c.json(await Promise.all(all.map(async (r) => ({ rubric: r, hash: await rubricHash(r) }))));
  });
  app.post("/api/rubrics", async (c) => {
    const orgId = org(c);
    await seedRubric(orgId);
    const rubric = parseRubric((await c.req.json()) as unknown);
    const versions = (await deps.store.list<Rubric>(orgId, C.rubrics)).filter((r) => r.id === rubric.id);
    const max = versions.reduce((m, r) => Math.max(m, r.version), 0);
    if (rubric.version !== max + 1) throw new HttpError(409, `Rubric versions are immutable. The next version of '${rubric.id}' must be ${max + 1}.`);
    await deps.store.put(orgId, C.rubrics, `${rubric.id}@${rubric.version}`, rubric);
    return c.json({ rubric, hash: await rubricHash(rubric) }, 201);
  });

  // A bounded way for a program with no browser to run the real pipeline once, with no cookie, no workspace and nothing stored.
  const DemoBodySchema = z.object({ problem: z.string().trim().min(20).max(600) });
  app.get("/api/demo/investigate", (c) => c.json({
    what: "Runs the real investigation pipeline once on a problem you describe, and returns the dossier. Nothing is stored and nothing is added to the shared library.",
    method: "POST", contentType: "application/json", body: { problem: "20 to 600 characters describing a problem" },
    example: `curl -X POST ${publicOrigin(c)}/api/demo/investigate -H "content-type: application/json" -d '{"problem":"Small businesses spend hours each week reconciling supplier invoices by hand."}'`,
    returns: "The dossier: result.verdict, result.lowerBound and upperBound, result.criteria (a score or Unknown for each), evidence with quotes and source links, warnings and modelsUsed.",
    limits: "Takes 10 to 40 seconds. Limited per address and per day, and 2 runs at a time. A 429 answer says which limit was reached.",
  }));
  app.post("/api/demo/investigate", async (c) => {
    const model = requireModel();
    const b = await body(c, DemoBodySchema);
    const problem = await userIdeaRecord(b.problem, now());
    const libraryRecords = deps.corpus ? independentOnly(await deps.corpus.search(problem.statement, 8)).map(corpusItemToRecord) : [];
    const pageFetcher = deps.fetchPage ?? ((u: string) => fetchPublicPage(u));
    return runAsJob(c, "investigate", async () => {
      const dossier = await guard(() =>
        investigateProblem({ problem, corpus: new Corpus(libraryRecords), rubric: ZECODE_PROBLEM_DISCOVERY_RUBRIC, model: new BudgetedModel(model, { maxCalls: deps.maxModelCallsPerRun ?? 30 }), now: now(), ...(deps.search ? { search: deps.search, fetchPage: pageFetcher } : {}) }),
      );
      return { demo: true, stored: false, ...dossier };
    }, b);
  });
  // ---------- demo evaluation: the real pipeline on a preconfigured competition ----------
  const DemoEvaluateSchema = z.object({
    repository: z.string().trim().max(200).regex(/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/, "Use a public https://github.com/<owner>/<repo> address.").optional(),
    claims: z.array(z.string().trim().min(5).max(200)).min(1).max(5).optional(),
    problem: z.string().trim().min(20).max(1500).optional(),
    solution: z.string().trim().min(20).max(1500).optional(),
  });
  app.get("/api/demo/evaluate", (c) => c.json({
    what: "Runs the real evaluation pipeline once on a preconfigured competition round and a sample submission, and returns the evaluation and the recommendation. Nothing is stored. The recommendation is not final: only a named person records a decision.",
    method: "POST", contentType: "application/json",
    body: { repository: `optional, a public GitHub repository address. Default: ${SAMPLE_REPOSITORY}`, claims: "optional, 1 to 5 statements about what the code does, each 5 to 200 characters. Default: four claims, one of which is false on purpose", problem: "optional, 20 to 1500 characters", solution: "optional, 20 to 1500 characters" },
    round: { name: "Prototype round (sample)", requires: ["problem_statement", "proposed_solution", "github_repository"], rubric: sampleRound().rubric.criteria.map((x) => ({ id: x.id, weight: x.weight })) },
    defaults: { repository: SAMPLE_REPOSITORY, claims: SAMPLE_CLAIMS, problem: SAMPLE_PROBLEM, solution: SAMPLE_SOLUTION },
    example: `curl -X POST ${publicOrigin(c)}/api/demo/evaluate -H "content-type: application/json" -d '{}'`,
    returns: "evaluation.recommendation (the action and its reasons), evaluation.artifacts (what was required and present), evaluation.implementation (each claim as verified, partially verified, unverified or confirmed noncompliant, with the files read), evaluation.repoAccess (read, or why it could not be: not_found_or_private, unreachable, too_large, unsupported_url), evaluation.repo (file count, top-level names, languages, tests, CI), evaluation.warnings.",
    limits: "Takes 10 to 60 seconds. The repository is downloaded as an archive and only read, never run. Limited per address and per day, and 2 runs at a time.",
  }));
  async function runSample(orgId: string, overrides: z.infer<typeof DemoEvaluateSchema>, independentRecords: ProblemRecord[]) {
    const model = requireModel();
    const round = sampleRound();
    const sub = sampleSubmission(now(), { ...(overrides.repository ? { repository: overrides.repository } : {}), ...(overrides.claims ? { claims: overrides.claims } : {}), ...(overrides.problem ? { problem: overrides.problem } : {}), ...(overrides.solution ? { solution: overrides.solution } : {}) });
    const result = await guard(() => evaluateSubmission({ model: new BudgetedModel(model, { maxCalls: deps.maxModelCallsPerRun ?? 60 }), independentRecords, ...(deps.repoProvider ? { repoProvider: deps.repoProvider } : {}), now: now() }, round, sub));
    return { round, sub, ...result, orgId };
  }
  app.post("/api/demo/evaluate", async (c) => {
    const b = await body(c, DemoEvaluateSchema);
    const related = deps.corpus ? independentOnly(await deps.corpus.search(b.problem ?? SAMPLE_PROBLEM, 8)).map(corpusItemToRecord) : [];
    requireModel();
    return runAsJob(c, "evaluate", async () => {
    const r = await runSample("demo", b, related);
    return { demo: true, stored: false, round: { name: r.round.roundName, requiredArtifacts: r.round.requiredArtifacts, rubric: r.round.rubric.criteria }, submission: { team: r.sub.team, claims: r.sub.claims, repository: r.sub.artifacts.find((a) => a.type === "github_repository")?.url }, evaluation: r.evaluation, decision: r.decision };
    }, b);
  });
  // The same run inside the visitor's own workspace, so the normal evaluation page and decision form work on it.
  app.post("/api/sample/evaluation", async (c) => {
    const orgId = org(c);
    const related = deps.corpus ? independentOnly(await deps.corpus.search(SAMPLE_PROBLEM, 8)).map(corpusItemToRecord) : [];
    const r = await runSample(orgId, {}, related);
    await deps.store.put(orgId, C.competitions, sampleCompetition(now()).id, sampleCompetition(now()));
    await deps.store.put(orgId, C.rounds, r.round.id, r.round);
    await deps.store.put(orgId, C.submissions, r.sub.id, r.sub);
    await deps.store.put(orgId, C.evaluations, r.evaluation.id, r.evaluation);
    await deps.store.put(orgId, C.decisions, r.decision.id, r.decision);
    return c.json({ competitionId: r.round.competitionId, roundId: r.round.id, submissionId: r.sub.id, evaluationId: r.evaluation.id });
  });
  // A recorded run, so a visitor (or an automated reviewer) can see a finished result without spending a model call. It is labelled as recorded in the app.
  app.get("/api/sample/dossier", (c) => c.json({ ...sampleDossier, recorded: true }));
  // ---------- shared library ----------
  async function sharingEnabled(orgId: string): Promise<boolean> {
    const s = await deps.store.get<{ enabled: boolean }>(orgId, C.settings, "sharing");
    return s ? s.enabled !== false : true;
  }
  app.get("/api/settings/sharing", async (c) => c.json({ enabled: await sharingEnabled(org(c)) }));
  app.put("/api/settings/sharing", async (c) => {
    const b = await body(c, z.object({ enabled: z.boolean() }));
    await deps.store.put(org(c), C.settings, "sharing", { enabled: b.enabled });
    return c.json({ enabled: b.enabled });
  });
  // Related publications from Crossref, as leads for the person to check. Never passed to an investigation as evidence.
  // Cached per workspace and query for 7 days, as Crossref's etiquette asks.
  app.get("/api/problems/:id/publications", async (c) => {
    const orgId = org(c);
    const problem = await deps.store.get<ProblemRecord>(orgId, C.problems, c.req.param("id"));
    if (!problem) throw new HttpError(404, "Problem not found.");
    const asked = (c.req.query("q") ?? "").replace(/\s+/g, " ").trim();
    const query = (asked || publicationKeywords(problem.statement)).slice(0, 180);
    if (!query) throw new HttpError(400, "Enter a few search terms first.");
    const key = `pub_${(await sha256Hex(query.toLowerCase())).slice(0, 20)}`;
    const cached = await deps.store.get<CrossrefLookup & { problemId: string }>(orgId, C.publications, key);
    if (cached && now().getTime() - Date.parse(cached.provenance.retrievedAt) < 7 * 86_400_000) return c.json({ ...cached, problemId: problem.id, cached: true });
    const lookup = deps.fetchPublications ?? ((q: string) => fetchCrossref({ query: q, signal: AbortSignal.timeout(15_000) }));
    let r: CrossrefLookup;
    try {
      r = await lookup(query);
    } catch (e) {
      if (e instanceof SourceError) throw new HttpError(503, e.message);
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new HttpError(503, "Crossref did not answer within 15 seconds. Try again.");
      throw e;
    }
    await deps.store.put(orgId, C.publications, key, { ...r, problemId: problem.id });
    return c.json({ ...r, problemId: problem.id, cached: false });
  });  app.get("/api/problems/:id/similar", async (c) => {
    const problem = await deps.store.get<ProblemRecord>(org(c), C.problems, c.req.param("id"));
    if (!problem) throw new HttpError(404, "Problem not found.");
    const m = topicMatch(problem.statement, await deps.store.list<LibraryTopic>(LIBRARY_ORG, TOPICS), now());
    if (!m) return c.json({ match: null });
    const t = m.topic;
    return c.json({ match: { topicId: t.id, summary: t.canonical, researchedAt: t.refreshedAt, similarity: Math.round(m.score * 100) / 100, evidenceCount: t.evidence.length, outcome: t.outcome, reuseCount: t.reuseCount } });
  });
  app.get("/api/library", async (c) => {
    const topics = await deps.store.list<LibraryTopic>(LIBRARY_ORG, TOPICS);
    return c.json({
      topics: topics.length,
      timesReused: topics.reduce((n, t) => n + t.reuseCount, 0),
      corpus: deps.corpus ? await deps.corpus.stats() : { total: 0, bySource: {} },
      recentTopics: topics.sort((a, b) => b.refreshedAt.localeCompare(a.refreshedAt)).slice(0, 10).map((t) => ({ id: t.id, summary: t.canonical, researchedAt: t.refreshedAt, verdict: t.outcome.verdict, evidenceCount: t.evidence.length, reuseCount: t.reuseCount })),
    });
  });
  app.get("/api/library/search", async (c) => {
    const q = (c.req.query("q") ?? "").slice(0, 300);
    const items = deps.corpus && q.trim().length >= 3 ? await deps.corpus.search(q, 20) : [];
    return c.json({ items: items.map((i) => ({ id: i.id, source: i.source, url: i.url, title: i.title, excerpt: i.excerpt, tags: i.tags.slice(0, 6), signals: i.signals, postedAt: i.postedAt, retrievedAt: i.retrievedAt, termsNote: i.termsNote })) });
  });
  app.post("/api/library/collect", async (c) => {
    const given = Buffer.from(c.req.header("x-collect-token") ?? "");
    const want = Buffer.from(deps.collectToken ?? "");
    if (!deps.collectToken || given.length !== want.length || !timingSafeEqual(given, want)) throw new HttpError(403, "Collecting is closed without the collect token.");
    if (!deps.corpus) throw new HttpError(503, "No corpus is configured.");
    const raw = await c.req.json().catch(() => ({}));
    const topics = z.object({ topics: z.array(z.string().max(80)).max(20).optional() }).safeParse(raw);
    const plan = topics.success && topics.data.topics?.length ? planForTopics(topics.data.topics) : undefined;
    return c.json(await collect(deps.corpus, plan, deps.collectKeys ?? {}));
  });
  // ---------- investigate (Innovator) ----------
  app.post("/api/problems/:id/investigate", async (c) => {
    const orgId = org(c);
    const model = requireModel();
    const b = await body(c, InvestigateBodySchema);
    const problem = await deps.store.get<ProblemRecord>(orgId, C.problems, c.req.param("id"));
    if (!problem) throw new HttpError(404, "Problem not found.");
    const rubric = await loadRubric(orgId, b.rubricId ?? ZECODE_PROBLEM_DISCOVERY_RUBRIC.id, b.rubricVersion);

    if (b.webSearch && !deps.search) throw new HttpError(503, "Web search is not configured. Set TAVILY_API_KEY, or leave web search off.");
    const pageFetcher = deps.fetchPage ?? ((u: string) => fetchPublicPage(u));
    const extra: SourceDocument[] = [];
    const fetchWarnings: string[] = [];
    for (const url of b.urls) {
      try {
        extra.push(await sourceFromRaw(await pageFetcher(url)));
      } catch (e) {
        fetchWarnings.push(`Could not read ${url}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const budgeted = new BudgetedModel(model, { maxCalls: deps.maxModelCallsPerRun ?? 30 });
    let dossier: Dossier;
    if (b.reuseTopicId) {
      const topic = await deps.store.get<LibraryTopic>(LIBRARY_ORG, TOPICS, b.reuseTopicId);
      if (!topic) throw new HttpError(404, "That earlier research is no longer in the library.");
      dossier = await guard(() => investigateFromLibrary({ problem, rubric, model: budgeted, research: toReusable(topic), now: now() }));
      await deps.store.put(LIBRARY_ORG, TOPICS, topic.id, { ...topic, reuseCount: topic.reuseCount + 1 });
    } else {
      const libraryRecords = deps.corpus ? (await deps.corpus.search(problem.statement, 8)).map(corpusItemToRecord) : [];
      const corpus = new Corpus([...(await deps.store.list<ProblemRecord>(orgId, C.problems)).filter((p) => p.kind === "documented_observation"), ...libraryRecords]);
      dossier = await guard(() =>
        investigateProblem({ problem, corpus, extraSources: extra, rubric, model: budgeted, now: now(), ...(b.webSearch && deps.search ? { search: deps.search, fetchPage: pageFetcher } : {}) }),
      );
      if (await sharingEnabled(orgId)) {
        // File the public part of the result in the shared library under a neutral description. Never blocks or fails the investigation.
        try { await Promise.race([contribute(deps.store, budgeted, problem.statement, dossier, now()), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 20_000))]); } catch { /* nothing is stored */ }
      }
    }
    dossier.warnings.unshift(...fetchWarnings);
    const id = `dos_${(await sha256Hex(`${problem.id}|${dossier.result.rubricHash}|${dossier.generatedAt}`)).slice(0, 16)}`;
    await deps.store.put(orgId, C.dossiers, id, { ...dossier, id });
    return c.json({ ...dossier, id });
  });
  app.get("/api/dossiers/:id", async (c) => {
    const d = await deps.store.get(org(c), C.dossiers, c.req.param("id"));
    if (!d) throw new HttpError(404, "Dossier not found.");
    return c.json(d);
  });

  // ---------- competitions, rounds, submissions (Evaluator) ----------
  app.post("/api/competitions", async (c) => {
    const b = await body(c, z.object({ name: z.string().min(1).max(200), description: z.string().max(2000).optional() }));
    const comp: Competition = CompetitionSchema.parse({ id: `comp_${(await sha256Hex(`${b.name}|${now().toISOString()}`)).slice(0, 12)}`, name: b.name, description: b.description ?? "", createdAt: now().toISOString() });
    await deps.store.put(org(c), C.competitions, comp.id, comp);
    return c.json(comp, 201);
  });
  app.get("/api/competitions", async (c) => c.json((await deps.store.list<Competition>(org(c), C.competitions)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  app.get("/api/competitions/:id/rounds", async (c) => c.json((await deps.store.list<Round>(org(c), C.rounds)).filter((r) => r.competitionId === c.req.param("id"))));
  app.post("/api/competitions/:id/rounds", async (c) => {
    const orgId = org(c);
    const comp = await deps.store.get<Competition>(orgId, C.competitions, c.req.param("id"));
    if (!comp) throw new HttpError(404, "Competition not found.");
    const input = RoundSchema.omit({ id: true, competitionId: true }).parse(await c.req.json());
    const rubric = parseRubric(input.rubric);
    const id = `round_${(await sha256Hex(`${comp.id}|${input.roundName}|${now().toISOString()}`)).slice(0, 12)}`;
    const round: Round = { ...input, rubric, id, competitionId: comp.id };
    await deps.store.put(orgId, C.rounds, id, round);
    return c.json(round, 201);
  });
  app.get("/api/rounds/:id", async (c) => {
    const r = await deps.store.get<Round>(org(c), C.rounds, c.req.param("id"));
    if (!r) throw new HttpError(404, "Round not found.");
    return c.json(r);
  });
  app.post("/api/rounds/:id/submissions", async (c) => {
    const orgId = org(c);
    const round = await deps.store.get<Round>(orgId, C.rounds, c.req.param("id"));
    if (!round) throw new HttpError(404, "Round not found.");
    const b = await body(c, SubmissionInputSchema);
    const id = `sub_${(await sha256Hex(`${round.id}|${b.team}|${now().toISOString()}|${Math.random()}`)).slice(0, 12)}`;
    const sub: Submission = { ...b, id, roundId: round.id, createdAt: now().toISOString() };
    await deps.store.put(orgId, C.submissions, id, sub);
    return c.json(sub, 201);
  });
  app.get("/api/rounds/:id/submissions", async (c) => {
    const orgId = org(c);
    const subs = (await deps.store.list<Submission>(orgId, C.submissions)).filter((s) => s.roundId === c.req.param("id"));
    const evals = await deps.store.list<Evaluation>(orgId, C.evaluations);
    const decisions = await deps.store.list<DecisionRecord>(orgId, C.decisions);
    return c.json(
      subs.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((s) => {
        const e = evals.filter((x) => x.submissionId === s.id).sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))[0];
        const d = e ? decisions.find((x) => x.id === e.decisionId) : undefined;
        return { id: s.id, team: s.team, createdAt: s.createdAt, artifactTypes: s.artifacts.map((a) => a.type), evaluationId: e?.id ?? null, recommendation: e?.recommendation.recommendation ?? null, humanDecision: d?.humanDecision?.decision ?? null, final: d ? isFinal(d) : false };
      }),
    );
  });
  app.get("/api/submissions/:id", async (c) => {
    const s = await deps.store.get<Submission>(org(c), C.submissions, c.req.param("id"));
    if (!s) throw new HttpError(404, "Submission not found.");
    return c.json(s);
  });
  app.post("/api/submissions/:id/evaluate", async (c) => {
    const orgId = org(c);
    const model = requireModel();
    const sub = await deps.store.get<Submission>(orgId, C.submissions, c.req.param("id"));
    if (!sub) throw new HttpError(404, "Submission not found.");
    const round = await deps.store.get<Round>(orgId, C.rounds, sub.roundId);
    if (!round) throw new HttpError(404, "Round not found.");
    const independentRecords = (await deps.store.list<ProblemRecord>(orgId, C.problems)).filter((p) => p.kind === "documented_observation");
    const { evaluation, decision } = await guard(() =>
      evaluateSubmission({ model: new BudgetedModel(model, { maxCalls: deps.maxModelCallsPerRun ?? 60 }), independentRecords, ...(deps.repoProvider ? { repoProvider: deps.repoProvider } : {}), now: now() }, round, sub),
    );
    await deps.store.put(orgId, C.evaluations, evaluation.id, evaluation);
    await deps.store.put(orgId, C.decisions, decision.id, decision);
    return c.json({ evaluation, decision });
  });
  app.get("/api/evaluations/:id", async (c) => {
    const orgId = org(c);
    const e = await deps.store.get<Evaluation>(orgId, C.evaluations, c.req.param("id"));
    if (!e) throw new HttpError(404, "Evaluation not found.");
    const decision = await deps.store.get<DecisionRecord>(orgId, C.decisions, e.decisionId);
    return c.json({ evaluation: e, decision });
  });
  app.post("/api/decisions/:id/human", async (c) => {
    const orgId = org(c);
    const rec = await deps.store.get<DecisionRecord>(orgId, C.decisions, c.req.param("id"));
    if (!rec) throw new HttpError(404, "Decision not found.");
    const b = await body(c, HumanDecisionSchema);
    const updated = recordHumanDecision(rec, { ...b, decidedAt: now().toISOString() });
    await deps.store.put(orgId, C.decisions, updated.id, updated);
    return c.json(updated);
  });
  app.post("/api/decisions/:id/appeals", async (c) => {
    const orgId = org(c);
    const rec = await deps.store.get<DecisionRecord>(orgId, C.decisions, c.req.param("id"));
    if (!rec) throw new HttpError(404, "Decision not found.");
    const b = await body(c, AppealSchema);
    const updated = openAppeal(rec, { id: `app_${rec.appeals.length + 1}`, openedBy: b.openedBy, openedAt: now().toISOString(), grounds: b.grounds });
    await deps.store.put(orgId, C.decisions, updated.id, updated);
    return c.json(updated, 201);
  });

  return app;
}
