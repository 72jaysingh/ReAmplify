import type { Pool } from "pg";
import type { LabEvaluation, LabSubmission, LabSyncRun, SubmissionQuery } from "./types.js";

/**
 * Storage for the Live Evaluation Lab, separate from the per-browser records. Two adapters: in memory (tests and local mode)
 * and Postgres (hosted, tables from migrations/20261225120000_create_live_lab.sql).
 */
export interface LabRepo {
  upsertSubmission(s: LabSubmission): Promise<void>;
  getSubmission(id: string): Promise<LabSubmission | undefined>;
  allSubmissionIds(): Promise<string[]>;
  querySubmissions(q: SubmissionQuery): Promise<{ items: (LabSubmission & { latestEvaluation: LatestEvaluation | null })[]; total: number }>;
  putEvaluation(e: LabEvaluation): Promise<void>;
  getEvaluation(id: string): Promise<LabEvaluation | undefined>;
  evaluationsFor(submissionId: string): Promise<LabEvaluation[]>;
  /** The newest finished evaluation with this cache key. */
  findDone(cacheKey: string): Promise<LabEvaluation | undefined>;
  /** A queued or running evaluation of this submission, if any. */
  findActive(submissionId: string): Promise<LabEvaluation | undefined>;
  stats(): Promise<{ submissions: number; removed: number; byCategory: Record<string, number>; withRepo: number; withLive: number; withVideo: number; evaluated: number; evaluations: number; running: number }>;
  latestDoneReports(limit: number): Promise<LabEvaluation[]>;
  /** The newest finished evaluation of every non-removed submission that has one. Feeds the public ranking and the rescore. */
  rankingRows(): Promise<{ submission: LabSubmission; evaluation: LabEvaluation }[]>;
  putSyncRun(r: LabSyncRun): Promise<void>;
  latestSyncRun(): Promise<LabSyncRun | undefined>;
}

/**
 * The newest evaluation of a submission as the list shows it: its status, and the Lab score once one has finished.
 * `lab` is null while nothing has finished or when the finished report predates lab-4 (no decision stored).
 */
export type LatestEvaluation = Pick<LabEvaluation, "id" | "status" | "finishedAt"> & { lab: { score: number | null; ranked: boolean } | null };
const labOf = (e: LabEvaluation | undefined) => (e?.report?.decision ? { score: e.report.decision.score, ranked: e.report.decision.ranked } : null);
const ACTIVE = new Set(["queued", "running"]);
function matches(s: LabSubmission, q: SubmissionQuery, evaluated: boolean): boolean {
  if (!q.includeRemoved && s.removed) return false;
  if (q.category && !s.categories.includes(q.category)) return false;
  if (q.hasRepo !== undefined && Boolean(s.githubUrl) !== q.hasRepo) return false;
  if (q.hasLive !== undefined && Boolean(s.liveUrl) !== q.hasLive) return false;
  if (q.hasVideo !== undefined && Boolean(s.videoUrl) !== q.hasVideo) return false;
  if (q.evaluated && (q.evaluated === "yes") !== evaluated) return false;
  if (q.q) {
    const needle = q.q.toLowerCase();
    if (![s.title, s.authorName, s.authorAlias ?? "", s.description].some((f) => f.toLowerCase().includes(needle))) return false;
  }
  return true;
}

export class MemoryLabRepo implements LabRepo {
  private readonly subs = new Map<string, LabSubmission>();
  private readonly evals = new Map<string, LabEvaluation>();
  private readonly runs = new Map<string, LabSyncRun>();
  constructor(private readonly onChange?: () => void) {}
  /** For local mode: a snapshot that can be written to disk and loaded back. */
  snapshot() { return { subs: [...this.subs.values()], evals: [...this.evals.values()], runs: [...this.runs.values()] }; }
  load(s: { subs: LabSubmission[]; evals: LabEvaluation[]; runs: LabSyncRun[] }) {
    for (const x of s.subs) this.subs.set(x.id, x);
    for (const x of s.evals) this.evals.set(x.id, x);
    for (const x of s.runs) this.runs.set(x.id, x);
  }
  private clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T; }
  async upsertSubmission(s: LabSubmission) { this.subs.set(s.id, this.clone(s)); this.onChange?.(); }
  async getSubmission(id: string) { const s = this.subs.get(id); return s ? this.clone(s) : undefined; }
  async allSubmissionIds() { return [...this.subs.keys()]; }
  private latestFor(id: string) {
    return [...this.evals.values()].filter((e) => e.submissionId === id).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0];
  }
  private latestDone(id: string) {
    return [...this.evals.values()].filter((e) => e.submissionId === id && e.status === "done").sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""))[0];
  }
  async querySubmissions(q: SubmissionQuery) {
    const all = [...this.subs.values()].filter((s) => matches(s, q, Boolean(this.latestDone(s.id))));
    const pub = (s: LabSubmission) => s.publishedAt ?? "";
    const sorters: Record<NonNullable<SubmissionQuery["sort"]>, (a: LabSubmission, b: LabSubmission) => number> = {
      published_desc: (a, b) => pub(b).localeCompare(pub(a)) || a.id.localeCompare(b.id),
      published_asc: (a, b) => pub(a).localeCompare(pub(b)) || a.id.localeCompare(b.id),
      title: (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
      recently_changed: (a, b) => b.contentChangedAt.localeCompare(a.contentChangedAt) || a.id.localeCompare(b.id),
      recently_evaluated: (a, b) => (this.latestDone(b.id)?.finishedAt ?? "").localeCompare(this.latestDone(a.id)?.finishedAt ?? "") || a.id.localeCompare(b.id),
    };
    all.sort(sorters[q.sort ?? "published_desc"]);
    const start = (q.page - 1) * q.pageSize;
    const items = all.slice(start, start + q.pageSize).map((s) => {
      const e = this.latestFor(s.id);
      const done = this.latestDone(s.id);
      return { ...this.clone(s), latestEvaluation: e ? { id: e.id, status: e.status, finishedAt: e.finishedAt, lab: labOf(done) } : null };
    });
    return { items, total: all.length };
  }
  async putEvaluation(e: LabEvaluation) { this.evals.set(e.id, this.clone(e)); this.onChange?.(); }
  async getEvaluation(id: string) { const e = this.evals.get(id); return e ? this.clone(e) : undefined; }
  async evaluationsFor(submissionId: string) {
    return [...this.evals.values()].filter((e) => e.submissionId === submissionId).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).map((e) => this.clone(e));
  }
  async findDone(cacheKey: string) {
    const e = [...this.evals.values()].filter((x) => x.cacheKey === cacheKey && x.status === "done").sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""))[0];
    return e ? this.clone(e) : undefined;
  }
  async findActive(submissionId: string) {
    const e = [...this.evals.values()].find((x) => x.submissionId === submissionId && ACTIVE.has(x.status));
    return e ? this.clone(e) : undefined;
  }
  async stats() {
    const subs = [...this.subs.values()];
    const live = subs.filter((s) => !s.removed);
    const byCategory: Record<string, number> = {};
    for (const s of live) for (const c of s.categories) byCategory[c] = (byCategory[c] ?? 0) + 1;
    const evals = [...this.evals.values()];
    return {
      submissions: live.length, removed: subs.length - live.length, byCategory,
      withRepo: live.filter((s) => s.githubUrl).length, withLive: live.filter((s) => s.liveUrl).length, withVideo: live.filter((s) => s.videoUrl).length,
      evaluated: new Set(evals.filter((e) => e.status === "done").map((e) => e.submissionId)).size,
      evaluations: evals.filter((e) => e.status === "done").length,
      running: evals.filter((e) => ACTIVE.has(e.status)).length,
    };
  }
  async latestDoneReports(limit: number) {
    return [...this.evals.values()].filter((e) => e.status === "done").sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? "")).slice(0, limit).map((e) => this.clone(e));
  }
  async rankingRows() {
    const out: { submission: LabSubmission; evaluation: LabEvaluation }[] = [];
    for (const s of this.subs.values()) {
      if (s.removed) continue;
      const e = this.latestDone(s.id);
      if (e) out.push({ submission: this.clone(s), evaluation: this.clone(e) });
    }
    return out;
  }
  async putSyncRun(r: LabSyncRun) { this.runs.set(r.id, this.clone(r)); this.onChange?.(); }
  async latestSyncRun() {
    const r = [...this.runs.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    return r ? this.clone(r) : undefined;
  }
}

/** Postgres adapter. Every query is parameterised. Rows keep the full object in jsonb plus the columns queries filter and sort on. */
export class PostgresLabRepo implements LabRepo {
  constructor(private readonly pool: () => Promise<Pool>) {}
  private async q(sql: string, params: unknown[] = []) { return (await this.pool()).query(sql, params); }
  async upsertSubmission(s: LabSubmission) {
    await this.q(
      `insert into public.lab_submissions (id, title, author_name, categories, has_repo, has_live, has_video, published_at, content_hash, content_changed_at, removed, search_text, data, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb, now())
       on conflict (id) do update set title=excluded.title, author_name=excluded.author_name, categories=excluded.categories, has_repo=excluded.has_repo,
         has_live=excluded.has_live, has_video=excluded.has_video, published_at=excluded.published_at, content_hash=excluded.content_hash,
         content_changed_at=excluded.content_changed_at, removed=excluded.removed, search_text=excluded.search_text, data=excluded.data, updated_at=now()`,
      [s.id, s.title, s.authorName, s.categories, Boolean(s.githubUrl), Boolean(s.liveUrl), Boolean(s.videoUrl), s.publishedAt, s.contentHash, s.contentChangedAt, s.removed,
        [s.title, s.authorName, s.authorAlias ?? "", s.description].join("\n").toLowerCase(), JSON.stringify(s)],
    );
  }
  async getSubmission(id: string) {
    const r = await this.q("select data from public.lab_submissions where id = $1", [id]);
    return r.rows[0]?.data as LabSubmission | undefined;
  }
  async allSubmissionIds() { return (await this.q("select id from public.lab_submissions")).rows.map((r) => r.id as string); }
  async querySubmissions(q: SubmissionQuery) {
    const where: string[] = [];
    const p: unknown[] = [];
    const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replace("?", `$${p.length}`)); };
    if (!q.includeRemoved) where.push("s.removed = false");
    if (q.category) add("? = any(s.categories)", q.category);
    if (q.hasRepo !== undefined) add("s.has_repo = ?", q.hasRepo);
    if (q.hasLive !== undefined) add("s.has_live = ?", q.hasLive);
    if (q.hasVideo !== undefined) add("s.has_video = ?", q.hasVideo);
    if (q.q) add("s.search_text like ?", `%${q.q.toLowerCase().replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    if (q.evaluated === "yes") where.push("exists (select 1 from public.lab_evaluations d where d.submission_id = s.id and d.status = 'done')");
    if (q.evaluated === "no") where.push("not exists (select 1 from public.lab_evaluations d where d.submission_id = s.id and d.status = 'done')");
    const order = {
      published_desc: "s.published_at desc nulls last, s.id",
      published_asc: "s.published_at asc nulls last, s.id",
      title: "s.title, s.id",
      recently_changed: "s.content_changed_at desc, s.id",
      recently_evaluated: "(select max(finished_at) from public.lab_evaluations d where d.submission_id = s.id and d.status = 'done') desc nulls last, s.id",
    }[q.sort ?? "published_desc"];
    const w = where.length ? `where ${where.join(" and ")}` : "";
    const total = Number((await this.q(`select count(*)::int as n from public.lab_submissions s ${w}`, p)).rows[0].n);
    p.push(q.pageSize, (q.page - 1) * q.pageSize);
    const rows = (await this.q(
      `select s.data, l.id as e_id, l.status as e_status, l.finished_at as e_finished, d.score, d.ranked, d.has_decision from public.lab_submissions s
       left join lateral (select id, status, finished_at from public.lab_evaluations e where e.submission_id = s.id order by requested_at desc limit 1) l on true
       left join lateral (select (data->'report'->'decision'->>'score')::float as score, (data->'report'->'decision'->>'ranked')::boolean as ranked, (data->'report'->'decision') is not null as has_decision from public.lab_evaluations e where e.submission_id = s.id and e.status = 'done' order by finished_at desc limit 1) d on true
       ${w} order by ${order} limit $${p.length - 1} offset $${p.length}`, p)).rows;
    return {
      total,
      items: rows.map((r) => ({ ...(r.data as LabSubmission), latestEvaluation: r.e_id ? { id: r.e_id as string, status: r.e_status, finishedAt: r.e_finished ? new Date(r.e_finished).toISOString() : null, lab: r.has_decision ? { score: r.score === null || r.score === undefined ? null : Number(r.score), ranked: r.ranked === true } : null } : null })),
    };
  }
  async putEvaluation(e: LabEvaluation) {
    await this.q(
      `insert into public.lab_evaluations (id, submission_id, status, cache_key, requested_at, finished_at, data) values ($1,$2,$3,$4,$5,$6,$7::jsonb)
       on conflict (id) do update set status=excluded.status, finished_at=excluded.finished_at, data=excluded.data`,
      [e.id, e.submissionId, e.status, e.cacheKey, e.requestedAt, e.finishedAt, JSON.stringify(e)],
    );
  }
  async getEvaluation(id: string) { return (await this.q("select data from public.lab_evaluations where id = $1", [id])).rows[0]?.data as LabEvaluation | undefined; }
  async evaluationsFor(submissionId: string) {
    return (await this.q("select data from public.lab_evaluations where submission_id = $1 order by requested_at desc limit 50", [submissionId])).rows.map((r) => r.data as LabEvaluation);
  }
  async findDone(cacheKey: string) {
    return (await this.q("select data from public.lab_evaluations where cache_key = $1 and status = 'done' order by finished_at desc limit 1", [cacheKey])).rows[0]?.data as LabEvaluation | undefined;
  }
  async findActive(submissionId: string) {
    return (await this.q("select data from public.lab_evaluations where submission_id = $1 and status in ('queued','running') order by requested_at desc limit 1", [submissionId])).rows[0]?.data as LabEvaluation | undefined;
  }
  async stats() {
    const s = (await this.q(`select count(*) filter (where not removed)::int as subs, count(*) filter (where removed)::int as removed,
      count(*) filter (where not removed and has_repo)::int as repo, count(*) filter (where not removed and has_live)::int as live, count(*) filter (where not removed and has_video)::int as video
      from public.lab_submissions`)).rows[0];
    const cats = (await this.q("select c, count(*)::int as n from public.lab_submissions, unnest(categories) c where not removed group by c")).rows;
    const e = (await this.q(`select count(distinct submission_id) filter (where status='done')::int as evaluated, count(*) filter (where status='done')::int as done,
      count(*) filter (where status in ('queued','running'))::int as running from public.lab_evaluations`)).rows[0];
    return { submissions: s.subs, removed: s.removed, byCategory: Object.fromEntries(cats.map((r) => [r.c, r.n])), withRepo: s.repo, withLive: s.live, withVideo: s.video, evaluated: e.evaluated, evaluations: e.done, running: e.running };
  }
  async latestDoneReports(limit: number) {
    return (await this.q("select data from public.lab_evaluations where status = 'done' order by finished_at desc limit $1", [limit])).rows.map((r) => r.data as LabEvaluation);
  }
  async rankingRows() {
    const rows = (await this.q(
      `select distinct on (e.submission_id) s.data as sub, e.data as ev from public.lab_evaluations e
       join public.lab_submissions s on s.id = e.submission_id
       where e.status = 'done' and s.removed = false
       order by e.submission_id, e.finished_at desc nulls last`)).rows;
    return rows.map((r) => ({ submission: r.sub as LabSubmission, evaluation: r.ev as LabEvaluation }));
  }
  async putSyncRun(r: LabSyncRun) {
    await this.q(`insert into public.lab_sync_runs (id, started_at, status, data) values ($1,$2,$3,$4::jsonb) on conflict (id) do update set status=excluded.status, data=excluded.data`,
      [r.id, r.startedAt, r.status, JSON.stringify(r)]);
  }
  async latestSyncRun() { return (await this.q("select data from public.lab_sync_runs order by started_at desc limit 1")).rows[0]?.data as LabSyncRun | undefined; }
}
