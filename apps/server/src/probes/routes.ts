import { timingSafeEqual } from "node:crypto";
import type { Hono, Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { ModelPort } from "@reamplify/agents";
import { PROBE_KINDS, type JobQueue } from "@reamplify/probes/jobs";
/**
 * The API the check workers use. A worker holds no AWS credentials at all (its cloud task has no IAM role): it takes and reports jobs,
 * and asks for model calls, only through these routes, with the worker token in the x-probes-token header. A hostile page or video
 * inside the worker can then reach no cloud credentials, and the server decides which models may be called.
 */
export interface ProbeRouteDeps {
  queue: JobQueue;
  /** The worker token (PROBES_WORKER_TOKEN). Without it the routes answer 403. */
  token?: string;
  /** Models by role. The worker names a role, never a model id. */
  models: Partial<Record<ModelRole, ModelPort>>;
}
export const MODEL_ROLES = ["weak", "strong", "video"] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];

const kind = z.enum(PROBE_KINDS);
const owner = z.string().min(1).max(100);
const leaseMs = z.number().int().min(10_000).max(15 * 60_000);
const Enqueue = z.object({ kind, dedupeKey: z.string().min(1).max(500), input: z.unknown(), maxAttempts: z.number().int().min(1).max(5).optional(), fresh: z.boolean().optional() });
const Claim = z.object({ kinds: z.array(kind).min(1), owner, leaseMs });
const Model = z.object({
  role: z.enum(MODEL_ROLES), system: z.string().max(20_000), user: z.string().max(200_000), maxTokens: z.number().int().min(1).max(4000).optional(),
  images: z.array(z.object({ format: z.enum(["jpeg", "png"]), base64: z.string().max(5_000_000) })).max(20).optional(),
});

export function registerProbeRoutes(app: Hono, d: ProbeRouteDeps): void {
  const ok = (c: Context) => {
    if (!d.token) return false;
    const given = Buffer.from(c.req.header("x-probes-token") ?? ""), want = Buffer.from(d.token);
    return given.length === want.length && timingSafeEqual(given, want);
  };
  const deny = (c: Context) => c.json({ error: "The worker token is required.", code: "token_required" }, 403);
  const parse = async <T>(c: Context, s: z.ZodType<T>) => s.safeParse(await c.req.json().catch(() => null));
  const limit = bodyLimit({ maxSize: 5 * 1024 * 1024, onError: (c) => c.json({ error: "The request is larger than 5 MB.", code: "too_large" }, 413) });

  app.post("/api/probes/jobs", limit, async (c) => {
    if (!ok(c)) return deny(c);
    const b = await parse(c, Enqueue);
    if (!b.success) return c.json({ error: "Invalid job.", issues: b.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
    const r = await d.queue.enqueue(b.data.kind, b.data.dedupeKey, b.data.input, { ...(b.data.maxAttempts ? { maxAttempts: b.data.maxAttempts } : {}), reuseDone: !b.data.fresh });
    return c.json(r, r.reused ? 200 : 201);
  });
  app.get("/api/probes/jobs", async (c) => {
    if (!ok(c)) return deny(c);
    const q = z.object({ kind, dedupeKey: z.string().min(1).max(500) }).safeParse({ kind: c.req.query("kind"), dedupeKey: c.req.query("dedupeKey") });
    if (!q.success) return c.json({ error: "Invalid history query." }, 400);
    return c.json({ jobs: await d.queue.history(q.data.kind, q.data.dedupeKey) });
  });
  app.get("/api/probes/jobs/:id", async (c) => {
    if (!ok(c)) return deny(c);
    const j = await d.queue.get(c.req.param("id"));
    return j ? c.json(j) : c.json({ error: "No such job." }, 404);
  });
  app.post("/api/probes/claim", limit, async (c) => {
    if (!ok(c)) return deny(c);
    const b = await parse(c, Claim);
    if (!b.success) return c.json({ error: "Invalid claim." }, 400);
    return c.json({ job: await d.queue.claim(b.data.kinds, b.data.owner, b.data.leaseMs) });
  });
  app.post("/api/probes/jobs/:id/renew", limit, async (c) => {
    if (!ok(c)) return deny(c);
    const b = await parse(c, z.object({ owner, leaseMs }));
    if (!b.success) return c.json({ error: "Invalid renewal." }, 400);
    return c.json({ ok: await d.queue.renew(c.req.param("id"), b.data.owner, b.data.leaseMs) });
  });
  app.post("/api/probes/jobs/:id/complete", limit, async (c) => {
    if (!ok(c)) return deny(c);
    const b = await parse(c, z.object({ owner, result: z.unknown() }));
    if (!b.success) return c.json({ error: "Invalid result." }, 400);
    return c.json({ ok: await d.queue.complete(c.req.param("id"), b.data.owner, b.data.result) });
  });
  app.post("/api/probes/jobs/:id/fail", limit, async (c) => {
    if (!ok(c)) return deny(c);
    const b = await parse(c, z.object({ owner, error: z.string().max(4000), retryInMs: z.number().int().min(0).max(60 * 60_000) }));
    if (!b.success) return c.json({ error: "Invalid failure report." }, 400);
    return c.json({ ok: await d.queue.fail(c.req.param("id"), b.data.owner, b.data.error, b.data.retryInMs) });
  });
  app.post("/api/probes/model", limit, async (c) => {
    if (!ok(c)) return deny(c);
    const b = await parse(c, Model);
    if (!b.success) return c.json({ error: "Invalid model request.", issues: b.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
    const model = d.models[b.data.role];
    if (!model) return c.json({ error: `No model is configured for the ${b.data.role} role.`, code: "model_not_configured" }, 503);
    try {
      const r = await model.generate({ system: b.data.system, user: b.data.user, ...(b.data.maxTokens ? { maxTokens: b.data.maxTokens } : {}), temperature: 0, ...(b.data.images ? { images: b.data.images.map((i) => ({ format: i.format, bytes: new Uint8Array(Buffer.from(i.base64, "base64")) })) } : {}) });
      return c.json(r);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e), code: "model_failed" }, 502);
    }
  });
}
