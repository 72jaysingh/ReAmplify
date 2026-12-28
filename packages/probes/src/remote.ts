import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ModelPort, ModelRequest, ModelResponse } from "@reamplify/agents";
import type { EnqueueOptions, Job, JobQueue } from "./jobs.js";
import type { ProbeKind, ProbeRun } from "./run.js";
/**
 * The worker's side of the worker API (apps/server/src/probes/routes.ts). A cloud worker has no AWS credentials, so its queue and its
 * models are these: HTTPS calls to ReAmplify with the worker token.
 */
export interface RemoteOptions { baseUrl: string; token: string; fetchImpl?: typeof fetch; timeoutMs?: number }
async function call<T>(o: RemoteOptions, method: string, path: string, body?: unknown): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await (o.fetchImpl ?? fetch)(`${o.baseUrl.replace(/\/$/, "")}${path}`, { method, headers: { "content-type": "application/json", "x-probes-token": o.token }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(o.timeoutMs ?? 120_000) });
      const j = (await r.json().catch(() => ({}))) as T & { error?: string };
      if (r.status >= 500 && attempt < 2) { last = new Error(j.error ?? `HTTP ${r.status}`); await new Promise((s) => setTimeout(s, 2000 * (attempt + 1))); continue; }
      if (!r.ok) throw Object.assign(new Error(j.error ?? `HTTP ${r.status}`), { status: r.status });
      return j;
    } catch (e) {
      if ((e as { status?: number }).status) throw e;
      last = e;
      await new Promise((s) => setTimeout(s, 2000 * (attempt + 1)));
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}
export class HttpJobQueue implements JobQueue {
  constructor(private readonly o: RemoteOptions) {}
  async enqueue<I>(kind: ProbeKind, dedupeKey: string, input: I, e: EnqueueOptions = {}) {
    return call<{ job: Job<I>; reused: "running" | "done" | null }>(this.o, "POST", "/api/probes/jobs", { kind, dedupeKey, input, ...(e.maxAttempts ? { maxAttempts: e.maxAttempts } : {}), ...(e.reuseDone === false ? { fresh: true } : {}) });
  }
  async claim(kinds: readonly ProbeKind[], owner: string, leaseMs: number) { return (await call<{ job: Job | null }>(this.o, "POST", "/api/probes/claim", { kinds, owner, leaseMs })).job; }
  async renew(id: string, owner: string, leaseMs: number) { return (await call<{ ok: boolean }>(this.o, "POST", `/api/probes/jobs/${encodeURIComponent(id)}/renew`, { owner, leaseMs })).ok; }
  async complete(id: string, owner: string, result: unknown) { return (await call<{ ok: boolean }>(this.o, "POST", `/api/probes/jobs/${encodeURIComponent(id)}/complete`, { owner, result })).ok; }
  async fail(id: string, owner: string, error: string, retryInMs: number) { return (await call<{ ok: boolean }>(this.o, "POST", `/api/probes/jobs/${encodeURIComponent(id)}/fail`, { owner, error, retryInMs })).ok; }
  async history(kind: ProbeKind, dedupeKey: string) { return (await call<{ jobs: Job[] }>(this.o, "GET", `/api/probes/jobs?kind=${encodeURIComponent(kind)}&dedupeKey=${encodeURIComponent(dedupeKey)}`)).jobs; }
  async get(id: string) { try { return await call<Job>(this.o, "GET", `/api/probes/jobs/${encodeURIComponent(id)}`); } catch (e) { if ((e as { status?: number }).status === 404) return null; throw e; } }
}
/** A model reached through the worker API by role. The server decides which model a role means. */
export class RemoteModel implements ModelPort {
  readonly id: string;
  constructor(private readonly o: RemoteOptions, private readonly role: "weak" | "strong" | "video") { this.id = `remote:${role}`; }
  async generate(req: ModelRequest): Promise<ModelResponse> {
    return call<ModelResponse>(this.o, "POST", "/api/probes/model", { role: this.role, system: req.system, user: req.user, ...(req.maxTokens ? { maxTokens: req.maxTokens } : {}), ...(req.images ? { images: req.images.map((i) => ({ format: i.format, base64: Buffer.from(i.bytes).toString("base64") })) } : {}) });
  }
}
/**
 * The run as it is reported back: the report plus the images it cites, inline as base64, within a size budget (the API takes 5 MB).
 * Images are added in the order given; those over the budget are left out and counted in `imagesLeftOut`.
 */
export async function packResult(run: ProbeRun, dir: string, wanted: string[], budgetBytes = 3_500_000): Promise<{ run: ProbeRun; images: Record<string, string>; imagesLeftOut: number }> {
  const images: Record<string, string> = {};
  let used = Buffer.byteLength(JSON.stringify(run)), left = 0;
  for (const id of wanted) {
    const a = run.artifacts.find((x) => x.id === id);
    if (!a?.path) continue;
    const b64 = (await readFile(join(dir, a.path))).toString("base64");
    if (used + b64.length > budgetBytes) { left++; continue; }
    images[id] = b64;
    used += b64.length;
  }
  return { run, images, imagesLeftOut: left };
}
