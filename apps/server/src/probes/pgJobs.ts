import type { Pool } from "pg";
import { jobId, type EnqueueOptions, type Job, type JobQueue } from "@reamplify/probes/jobs";
import type { ProbeKind } from "@reamplify/probes/jobs";
/**
 * The job queue in Postgres (table public.probe_jobs, migration 20261227120000). Same guarantees as MemoryJobQueue.
 * Taking a job is one conditional UPDATE that succeeds only while the job is still free, so two workers can never both own it;
 * every later write checks the lease owner and its expiry in the same statement.
 */
type Row = { id: string; kind: ProbeKind; dedupe_key: string; status: Job["status"]; attempts: number; max_attempts: number; available_at: Date | string; lease_owner: string | null; lease_until: Date | string | null; input: unknown; result: unknown; last_error: string | null; created_at: Date | string; updated_at: Date | string };
const iso = (v: Date | string | null) => (v === null ? null : new Date(v).toISOString());
const toJob = (r: Row): Job => ({ id: r.id, kind: r.kind, dedupeKey: r.dedupe_key, input: r.input, status: r.status, attempts: r.attempts, maxAttempts: r.max_attempts, availableAt: iso(r.available_at)!, leaseOwner: r.lease_owner, leaseUntil: iso(r.lease_until), result: r.result ?? null, lastError: r.last_error, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)! });

export class PostgresJobQueue implements JobQueue {
  constructor(private readonly pool: () => Promise<Pool>, private readonly now: () => Date = () => new Date()) {}
  private async q(sql: string, p: unknown[] = []) { return (await this.pool()).query(sql, p); }
  private at(ms = 0) { return new Date(this.now().getTime() + ms).toISOString(); }

  async enqueue<I>(kind: ProbeKind, dedupeKey: string, input: I, o: EnqueueOptions = {}) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const rows = (await this.q("select * from public.probe_jobs where kind = $1 and dedupe_key = $2 order by created_at desc", [kind, dedupeKey])).rows as Row[];
      const active = rows.find((r) => r.status === "queued" || r.status === "running");
      if (active) return { job: toJob(active) as Job<I>, reused: "running" as const };
      const done = rows.find((r) => r.status === "done");
      if (done && o.reuseDone !== false) return { job: toJob(done) as Job<I>, reused: "done" as const };
      const id = jobId(kind, dedupeKey, rows.length), t = this.at();
      try {
        const r = await this.q("insert into public.probe_jobs (id, kind, dedupe_key, status, attempts, max_attempts, available_at, input, created_at, updated_at) values ($1, $2, $3, 'queued', 0, $4, $5, $6, $5, $5) returning *", [id, kind, dedupeKey, o.maxAttempts ?? 3, t, JSON.stringify(input)]);
        return { job: toJob(r.rows[0] as Row) as Job<I>, reused: null };
      } catch (e) {
        // another request inserted the same job at the same moment: read it again
        if ((e as { code?: string }).code !== "23505" && !/duplicate|unique/i.test(String((e as Error).message))) throw e;
      }
    }
    throw new Error("Could not queue the job: it kept colliding with another request.");
  }

  async claim(kinds: readonly ProbeKind[], owner: string, leaseMs: number): Promise<Job | null> {
    const t = this.at();
    for (let tries = 0; tries < 5; tries++) {
      const cand = (await this.q("select id, status, attempts, max_attempts from public.probe_jobs where kind = any($1) and ((status = 'queued' and available_at <= $2) or (status = 'running' and lease_until < $2)) order by available_at limit 1", [kinds, t])).rows[0] as { id: string; status: string; attempts: number; max_attempts: number } | undefined;
      if (!cand) return null;
      if (cand.status === "running" && cand.attempts >= cand.max_attempts) {
        await this.q("update public.probe_jobs set status = 'dead', last_error = coalesce(last_error, 'The worker stopped answering on every attempt.'), lease_owner = null, lease_until = null, updated_at = $2 where id = $1 and status = 'running' and lease_until < $2", [cand.id, t]);
        continue;
      }
      const r = await this.q("update public.probe_jobs set status = 'running', attempts = attempts + 1, lease_owner = $2, lease_until = $3, updated_at = $4 where id = $1 and ((status = 'queued' and available_at <= $4) or (status = 'running' and lease_until < $4)) returning *", [cand.id, owner, this.at(leaseMs), t]);
      if (r.rows[0]) return toJob(r.rows[0] as Row);
    }
    return null;
  }
  private held = "id = $1 and status = 'running' and lease_owner = $2 and lease_until >= $3";
  async renew(id: string, owner: string, leaseMs: number) {
    return ((await this.q(`update public.probe_jobs set lease_until = $4, updated_at = $3 where ${this.held} returning id`, [id, owner, this.at(), this.at(leaseMs)])).rowCount ?? 0) > 0;
  }
  async complete(id: string, owner: string, result: unknown) {
    return ((await this.q(`update public.probe_jobs set status = 'done', result = $4, lease_owner = null, lease_until = null, last_error = null, updated_at = $3 where ${this.held} returning id`, [id, owner, this.at(), JSON.stringify(result)])).rowCount ?? 0) > 0;
  }
  async fail(id: string, owner: string, error: string, retryInMs: number) {
    return ((await this.q(`update public.probe_jobs set status = case when attempts >= max_attempts then 'dead' else 'queued' end, last_error = $4, lease_owner = null, lease_until = null, available_at = case when attempts >= max_attempts then $3::timestamptz else $5::timestamptz end, updated_at = $3 where ${this.held} returning id`, [id, owner, this.at(), error.slice(0, 4000), this.at(retryInMs)])).rowCount ?? 0) > 0;
  }
  async get(id: string) {
    const r = (await this.q("select * from public.probe_jobs where id = $1", [id])).rows[0] as Row | undefined;
    return r ? toJob(r) : null;
  }
  async history(kind: ProbeKind, dedupeKey: string) {
    const r = await this.q("select id, kind, dedupe_key, status, attempts, max_attempts, available_at, lease_owner, lease_until, input, case when result is null then null else jsonb_build_object('run', result->'run') end as result, last_error, created_at, updated_at from public.probe_jobs where kind = $1 and dedupe_key = $2 order by created_at", [kind, dedupeKey]);
    return (r.rows as Row[]).map(toJob);
  }
}
