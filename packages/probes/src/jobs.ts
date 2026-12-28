/**
 * The one job system for every check (video, site, code, problem). Owner's decision 2026-12-26: a job table in the existing Postgres
 * database instead of DynamoDB, Streams, SQS and EventBridge. This file is the contract and an in-memory version for tests and local runs;
 * apps/server/src/probes/pgJobs.ts is the Postgres version.
 *
 * Guarantees:
 * - Dedup: one active job per (kind, dedupeKey). Asking again returns the existing job, or the finished one when its result is reusable.
 * - Leases: a worker owns a job only until leaseUntil and renews it while working. A crashed worker's job is taken again after the lease ends.
 * - Retries: a failed attempt is retried after a growing delay; after maxAttempts the job is "dead" and keeps its last error for a person.
 * - A result is written once, by the lease holder, together with the status change.
 */
import { sha256, type ProbeKind } from "./run.js";

export type JobStatus = "queued" | "running" | "done" | "dead";
export interface Job<I = unknown, R = unknown> {
  id: string;
  kind: ProbeKind;
  dedupeKey: string;
  input: I;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  /** When the job may next be taken (a retry waits). */
  availableAt: string;
  leaseOwner: string | null;
  leaseUntil: string | null;
  result: R | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface EnqueueOptions { maxAttempts?: number; /** Reuse a finished result instead of running again. Default true. */ reuseDone?: boolean }
export interface JobQueue {
  enqueue<I>(kind: ProbeKind, dedupeKey: string, input: I, o?: EnqueueOptions): Promise<{ job: Job<I>; reused: "running" | "done" | null }>;
  /** Takes the oldest available job of these kinds, or a job whose lease ran out, for leaseMs. Null when there is none. */
  claim(kinds: readonly ProbeKind[], owner: string, leaseMs: number): Promise<Job | null>;
  /** Extends the lease. False when this owner no longer holds the job (it was taken over): the worker must stop and not write. */
  renew(id: string, owner: string, leaseMs: number): Promise<boolean>;
  complete(id: string, owner: string, result: unknown): Promise<boolean>;
  /** Records a failed attempt: back to queued after `retryInMs`, or dead when attempts are used up. */
  fail(id: string, owner: string, error: string, retryInMs: number): Promise<boolean>;
  get(id: string): Promise<Job | null>;
  /**
   * Every job for this (kind, dedupeKey), oldest first by createdAt. `result` is reduced to `{run}` (images are dropped: they are megabytes).
   * A finished result is reused unless enqueue(..., {reuseDone:false}), so a second result exists only if someone asks for a fresh run.
   */
  history(kind: ProbeKind, dedupeKey: string): Promise<Job[]>;
}
/** The history view of a result: only its `run` property. */
export const slimResult = (r: unknown): unknown => (r === null || r === undefined ? null : { run: (r as { run?: unknown }).run });
export const jobId = (kind: ProbeKind, dedupeKey: string, n = 0) => `job_${sha256(`${kind}|${dedupeKey}|${n}`).slice(0, 20)}`;
/** Retry delay: 30 s, 2 min, 8 min, capped at 30 min. */
export const backoffMs = (attempt: number) => Math.min(30 * 60_000, 30_000 * 4 ** Math.max(0, attempt - 1));

export class MemoryJobQueue implements JobQueue {
  private readonly jobs = new Map<string, Job>();
  constructor(private readonly now: () => Date = () => new Date()) {}
  private t(ms = 0) { return new Date(this.now().getTime() + ms).toISOString(); }
  async enqueue<I>(kind: ProbeKind, dedupeKey: string, input: I, o: EnqueueOptions = {}) {
    const same = [...this.jobs.values()].filter((j) => j.kind === kind && j.dedupeKey === dedupeKey).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const active = same.find((j) => j.status === "queued" || j.status === "running");
    if (active) return { job: active as Job<I>, reused: "running" as const };
    const done = same.find((j) => j.status === "done");
    if (done && o.reuseDone !== false) return { job: done as Job<I>, reused: "done" as const };
    const job: Job<I> = { id: jobId(kind, dedupeKey, same.length), kind, dedupeKey, input, status: "queued", attempts: 0, maxAttempts: o.maxAttempts ?? 3, availableAt: this.t(), leaseOwner: null, leaseUntil: null, result: null, lastError: null, createdAt: this.t(), updatedAt: this.t() };
    this.jobs.set(job.id, job as Job);
    return { job, reused: null };
  }
  async claim(kinds: readonly ProbeKind[], owner: string, leaseMs: number): Promise<Job | null> {
    const nowIso = this.t();
    const ready = [...this.jobs.values()].filter((j) => kinds.includes(j.kind) && ((j.status === "queued" && j.availableAt <= nowIso) || (j.status === "running" && (j.leaseUntil ?? "") < nowIso))).sort((a, b) => a.availableAt.localeCompare(b.availableAt));
    const j = ready[0];
    if (!j) return null;
    // a job whose lease ran out was an attempt that never reported back
    if (j.status === "running" && j.attempts >= j.maxAttempts) { Object.assign(j, { status: "dead", lastError: j.lastError ?? "The worker stopped answering on every attempt.", leaseOwner: null, leaseUntil: null, updatedAt: nowIso }); return this.claim(kinds, owner, leaseMs); }
    Object.assign(j, { status: "running", attempts: j.attempts + 1, leaseOwner: owner, leaseUntil: this.t(leaseMs), updatedAt: nowIso });
    return { ...j };
  }
  private held(id: string, owner: string) { const j = this.jobs.get(id); return j && j.status === "running" && j.leaseOwner === owner && (j.leaseUntil ?? "") >= this.t() ? j : null; }
  async renew(id: string, owner: string, leaseMs: number) { const j = this.held(id, owner); if (!j) return false; j.leaseUntil = this.t(leaseMs); j.updatedAt = this.t(); return true; }
  async complete(id: string, owner: string, result: unknown) { const j = this.held(id, owner); if (!j) return false; Object.assign(j, { status: "done", result, leaseOwner: null, leaseUntil: null, lastError: null, updatedAt: this.t() }); return true; }
  async fail(id: string, owner: string, error: string, retryInMs: number) {
    const j = this.held(id, owner);
    if (!j) return false;
    const dead = j.attempts >= j.maxAttempts;
    Object.assign(j, { status: dead ? "dead" : "queued", lastError: error.slice(0, 4000), leaseOwner: null, leaseUntil: null, availableAt: this.t(dead ? 0 : retryInMs), updatedAt: this.t() });
    return true;
  }
  async get(id: string) { const j = this.jobs.get(id); return j ? { ...j } : null; }
  async history(kind: ProbeKind, dedupeKey: string) {
    return [...this.jobs.values()].filter((j) => j.kind === kind && j.dedupeKey === dedupeKey).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((j) => ({ ...j, result: slimResult(j.result) }));
  }
}
export type { ProbeKind } from "./run.js";
export { PROBE_KINDS } from "./run.js";
