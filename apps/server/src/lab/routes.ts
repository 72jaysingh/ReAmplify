import { timingSafeEqual } from "node:crypto";
import type { Context, Hono } from "hono";
import { z, ZodError } from "zod";
import { LAB_COMPETITION } from "./competition.js";
import { LabError, type LabService } from "./service.js";
import type { LabEvaluation } from "./types.js";

export interface LabRouteDeps {
  service: LabService;
  /** Secret for POST /api/lab/sync and for starting runs without the visitor limits. Sync is closed when absent. */
  syncToken?: string;
  /** Counts one new evaluation against the visitor limits. Returns a refusal, or null to go ahead. */
  limitEvaluation?: (c: Context) => Promise<{ code: string; error: string } | null>;
  /** When set, a read of the overview starts a background sync if the last one is older than this many hours. Off when absent. */
  autoSyncHours?: number;
  /** How long POST evaluate waits for a result before answering 202. */
  waitMs?: number;
}

const QuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().regex(/^[a-z-]{3,40}$/).optional(),
  evaluated: z.enum(["yes", "no"]).optional(),
  hasRepo: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  hasLive: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  hasVideo: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  includeRemoved: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  sort: z.enum(["published_desc", "published_asc", "title", "recently_changed", "recently_evaluated"]).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
const RankingQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(100) });
const IdSchema = z.string().regex(/^[A-Za-z0-9_-]{3,80}$/);
const RefSchema = z.string().regex(/^[A-Za-z0-9_-]{3,80}$/);
const EvaluateSchema = z.object({ force: z.boolean().default(false) }).default({ force: false });
const CompareSchema = z.object({ a: RefSchema, b: RefSchema }).refine((x) => x.a !== x.b, { message: "Pick two different submissions or evaluations." });
const SimulateSchema = z.object({ ref: RefSchema, weights: z.record(z.string().regex(/^[a-z0-9-]{2,60}$/), z.number().min(0).max(100)) });

/** The short form of an evaluation for job polling: status and progress, without the full report. */
export function jobView(e: LabEvaluation, origin: string) {
  return {
    jobId: e.id, evaluationId: e.id, submissionId: e.submissionId, status: e.status, stage: e.stage, requestedAt: e.requestedAt, startedAt: e.startedAt, finishedAt: e.finishedAt, error: e.error,
    statusUrl: `${origin}/api/lab/jobs/${e.id}`, evaluationUrl: `${origin}/api/lab/evaluations/${e.id}`,
    ...(e.status === "queued" || e.status === "running" ? { retryAfterSeconds: 5 } : {}),
  };
}

export function registerLabRoutes(app: Hono, d: LabRouteDeps): void {
  const svc = d.service;
  const origin = (c: Context) => {
    const host = c.req.header("x-forwarded-host") ?? c.req.header("host") ?? new URL(c.req.url).host;
    const proto = c.req.header("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
    return `${proto.split(",")[0]?.trim()}://${host}`;
  };
  const hasToken = (c: Context) => {
    if (!d.syncToken) return false;
    const given = Buffer.from(c.req.header("x-lab-token") ?? "");
    const want = Buffer.from(d.syncToken);
    return given.length === want.length && timingSafeEqual(given, want);
  };
  const fail = (c: Context, e: unknown) => {
    if (e instanceof LabError) return c.json({ error: e.message, code: e.code, retryable: e.retryable }, e.status);
    if (e instanceof ZodError) return c.json({ error: "Invalid request.", code: "invalid_request", retryable: false, issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
    if (e instanceof SyntaxError) return c.json({ error: "Body is not valid JSON.", code: "invalid_json", retryable: false }, 400);
    console.error("lab route failed:", e);
    const msg = e instanceof Error ? e.message : String(e);
    if (/ECONN|ETIMEDOUT|database|pool|relation .* does not exist/i.test(msg)) return c.json({ error: "The database did not answer. Retry in a few seconds.", code: "storage_unavailable", retryable: true }, 503);
    return c.json({ error: "Something failed on the server. Retry once.", code: "internal_error", retryable: true }, 500);
  };
  const route = (h: (c: Context) => Promise<Response>) => async (c: Context) => { try { return await h(c); } catch (e) { return fail(c, e); } };
  const jsonBody = async (c: Context) => { const t = await c.req.text(); return t.trim() ? JSON.parse(t) : {}; };

  app.get("/api/lab/overview", route(async (c) => {
    if (d.autoSyncHours && d.autoSyncHours > 0) {
      const last = (await svc.overview()).lastSync;
      const age = last ? Date.now() - new Date(last.startedAt).getTime() : Infinity;
      if (age > d.autoSyncHours * 3_600_000) void svc.sync("scheduled").catch(() => undefined);
    }
    return c.json({ ...(await svc.overview()), autoSync: d.autoSyncHours && d.autoSyncHours > 0 ? { everyHours: d.autoSyncHours } : null });
  }));

  // Public, no token: the top list. Cached for a minute by shared caches.
  app.get("/api/lab/ranking", route(async (c) => {
    const { limit } = RankingQuerySchema.parse(c.req.query());
    c.header("cache-control", "public, max-age=60");
    return c.json(await svc.ranking(limit));
  }));
  app.get("/api/lab/submissions", route(async (c) => {
    const q = QuerySchema.parse(c.req.query());
    const r = await svc.query(q);
    // the list omits the full write-up to stay small; GET /api/lab/submissions/:id has it
    const items = r.items.map(({ description, tags, ...rest }) => ({ ...rest, descriptionExcerpt: description.replace(/\s+/g, " ").slice(0, 240) }));
    return c.json({ items, page: q.page, pageSize: q.pageSize, total: r.total, totalPages: Math.max(1, Math.ceil(r.total / q.pageSize)) });
  }));

  app.get("/api/lab/submissions/:id", route(async (c) => {
    const s = await svc.getSubmission(IdSchema.parse(c.req.param("id")));
    const history = await svc.history(s.id);
    const latest = history.find((e) => e.status === "done") ?? null;
    return c.json({ submission: s, latestEvaluation: latest ? { id: latest.id, finishedAt: latest.finishedAt, score: latest.report?.decision?.score ?? null, ranked: latest.report?.decision?.ranked ?? null } : null, activeJob: history.find((e) => e.status === "queued" || e.status === "running") ? jobView(history.find((e) => e.status === "queued" || e.status === "running")!, origin(c)) : null });
  }));

  app.post("/api/lab/submissions/:id/evaluate", route(async (c) => {
    const id = IdSchema.parse(c.req.param("id"));
    const body = EvaluateSchema.parse(await jsonBody(c));
    const owner = hasToken(c);
    if (body.force && !owner) throw new LabError(403, "token_required", "Forcing a fresh evaluation needs the lab token. Without it, a finished evaluation with the same inputs is reused.");
    const { evaluation, reused } = await svc.requestEvaluation(id, { force: body.force, ...(owner || !d.limitEvaluation ? {} : { limit: () => d.limitEvaluation!(c) }) });
    if (reused === "cached") return c.json({ status: "done", reused: "cached", evaluation }, 200);
    // a new run: wait briefly, so a fast cached-repository run can answer at once
    if (reused === "new" && (d.waitMs ?? 0) > 0) {
      await Promise.race([svc.whenSettled(evaluation.id), new Promise((r) => setTimeout(r, d.waitMs))]);
      const now = await svc.getEvaluation(evaluation.id);
      if (now.status === "done") return c.json({ status: "done", reused: now.report?.reusedFrom ? "cached" : "new", evaluation: now }, 200);
      c.header("retry-after", "5");
      return c.json({ status: now.status, reused, job: jobView(now, origin(c)) }, 202);
    }
    c.header("retry-after", "5");
    return c.json({ status: evaluation.status, reused, job: jobView(evaluation, origin(c)) }, 202);
  }));

  app.get("/api/lab/jobs/:id", route(async (c) => {
    const e = await svc.getEvaluation(RefSchema.parse(c.req.param("id")));
    if (e.status === "queued" || e.status === "running") c.header("retry-after", "5");
    return c.json(jobView(e, origin(c)));
  }));

  app.get("/api/lab/evaluations/:id", route(async (c) => {
    const e = await svc.getEvaluation(RefSchema.parse(c.req.param("id")));
    return c.json({ evaluation: e, submission: await svc.getSubmission(e.submissionId) });
  }));

  app.get("/api/lab/submissions/:id/history", route(async (c) => {
    const h = await svc.history(IdSchema.parse(c.req.param("id")));
    return c.json({ items: h.map((e) => ({ id: e.id, status: e.status, requestedAt: e.requestedAt, finishedAt: e.finishedAt, inputs: e.inputs, cacheKey: e.cacheKey, reusedFrom: e.report?.reusedFrom ?? null, score: e.report?.decision?.score ?? null, ranked: e.report?.decision?.ranked ?? null, error: e.error })) });
  }));

  app.post("/api/lab/compare", route(async (c) => {
    const b = CompareSchema.parse(await jsonBody(c));
    return c.json(await svc.compare(b.a, b.b));
  }));

  app.post("/api/lab/simulate", route(async (c) => {
    const b = SimulateSchema.parse(await jsonBody(c));
    return c.json(await svc.simulate(b.ref, b.weights));
  }));

  const needToken = (c: Context) => {
    if (!d.syncToken) throw new LabError(403, "sync_closed", "This action is closed: no lab token is configured on this server.");
    if (!hasToken(c)) throw new LabError(403, "token_required", "This action needs the lab token in the x-lab-token header.");
  };
  app.post("/api/lab/rescore", route(async (c) => {
    needToken(c);
    const body = z.object({ submissionId: IdSchema.optional() }).default({}).parse(await jsonBody(c));
    return c.json(await svc.rescore(body.submissionId));
  }));
  app.post("/api/lab/probes/enqueue", route(async (c) => {
    needToken(c);
    return c.json(await svc.enqueueSiteChecks());
  }));
  app.get("/api/lab/queue", route(async (c) => {
    if (!d.syncToken) throw new LabError(403, "sync_closed", "Closed: no lab token is configured on this server.");
    if (!hasToken(c)) throw new LabError(403, "token_required", "This needs the lab token in the x-lab-token header.");
    return c.json(await svc.reviewQueue());
  }));
  app.post("/api/lab/restore", route(async (c) => {
    if (!d.syncToken) throw new LabError(403, "sync_closed", "Closed: no lab token is configured on this server.");
    if (!hasToken(c)) throw new LabError(403, "token_required", "This needs the lab token in the x-lab-token header.");
    return c.json(await svc.restoreComplete());
  }));
  app.post("/api/lab/sync", route(async (c) => {
    if (!d.syncToken) throw new LabError(403, "sync_closed", "Synchronisation is closed: no lab token is configured on this server.");
    if (!hasToken(c)) throw new LabError(403, "token_required", "Synchronisation needs the lab token in the x-lab-token header.");
    const run = await svc.sync("manual");
    return c.json({ run, source: LAB_COMPETITION.source }, run.status === "failed" ? 502 : 200);
  }));
}
