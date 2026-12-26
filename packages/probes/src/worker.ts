import { backoffMs, type Job, type JobQueue } from "./jobs.js";
import type { ProbeKind } from "./run.js";
/**
 * The worker loop. One process takes jobs of the kinds it has handlers for, one at a time, and stops after `idleExitMs` with nothing to do,
 * so a cloud task costs nothing when the queue is empty (owner's rule: no always-on resources).
 *
 * While a job runs the lease is renewed every third of `leaseMs`. If a renewal fails, another worker has taken the job over: this one
 * aborts the handler (its AbortSignal fires) and writes nothing.
 */
export type Handler = (input: unknown, ctx: { signal: AbortSignal; jobId: string; attempt: number }) => Promise<unknown>;
export interface WorkerOptions {
  queue: JobQueue;
  handlers: Partial<Record<ProbeKind, Handler>>;
  owner: string;
  leaseMs?: number;
  /** Stop after this long without a job. 0 means run one pass and stop (tests, one-shot runs). */
  idleExitMs?: number;
  pollMs?: number;
  /** Stop after this many jobs (a task that has run long gives way to a fresh one). */
  maxJobs?: number;
  log?: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}
export interface WorkerStats { done: number; failed: number; lostLease: number }
export async function runWorker(o: WorkerOptions): Promise<WorkerStats> {
  const kinds = Object.keys(o.handlers) as ProbeKind[];
  const leaseMs = o.leaseMs ?? 120_000, pollMs = o.pollMs ?? 5_000, idle = o.idleExitMs ?? 60_000;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const log = o.log ?? (() => undefined);
  const stats: WorkerStats = { done: 0, failed: 0, lostLease: 0 };
  let idleSince = now();
  while (stats.done + stats.failed + stats.lostLease < (o.maxJobs ?? Infinity)) {
    const job = await o.queue.claim(kinds, o.owner, leaseMs);
    if (!job) {
      if (now() - idleSince >= idle) break;
      await sleep(pollMs);
      continue;
    }
    await runOne(job);
    idleSince = now();
  }
  return stats;

  async function runOne(job: Job) {
    const ac = new AbortController();
    let lost = false;
    const timer = setInterval(() => {
      void o.queue.renew(job.id, o.owner, leaseMs).then((ok) => { if (!ok && !lost) { lost = true; ac.abort(new Error("lease lost")); } }, () => undefined);
    }, Math.max(1000, Math.floor(leaseMs / 3)));
    log(`start ${job.kind} ${job.id} attempt ${job.attempts}`);
    try {
      const result = await o.handlers[job.kind]!(job.input, { signal: ac.signal, jobId: job.id, attempt: job.attempts });
      if (lost || !(await o.queue.complete(job.id, o.owner, result))) { stats.lostLease++; log(`lost lease ${job.id}: result not written`); return; }
      stats.done++;
      log(`done ${job.id}`);
    } catch (e) {
      if (lost) { stats.lostLease++; return; }
      const msg = e instanceof Error ? e.message : String(e);
      await o.queue.fail(job.id, o.owner, msg, backoffMs(job.attempts));
      stats.failed++;
      log(`failed ${job.id}: ${msg}`);
    } finally {
      clearInterval(timer);
    }
  }
}
