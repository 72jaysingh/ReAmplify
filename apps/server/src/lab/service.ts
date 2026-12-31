import { canonicalJson, evaluateRubric, parseRubric, sha256Hex, type ProblemRecord } from "@reamplify/core";
import type { ModelPort, WebSearchPort } from "@reamplify/agents";
import { firstWebLink, type BuilderSubmission, type CorpusItem, type RawRecord } from "@reamplify/ingest";
import type { RepoHandle } from "../evaluate.js";
import type { Job, JobQueue } from "@reamplify/probes/jobs";
import { siteDedupeKey, type ProbeFact, type ProbeRun } from "@reamplify/probes/run";
import { LAB_COMPETITION, LAB_ENGINE_VERSION, LAB_REQUIREMENTS, OFFICIAL_CRITERIA, labRows, labRubric } from "./competition.js";
import { composeLabDecision, FLOW_WEIGHT, hasOurGaps, isIncomplete, moreComplete, SITE_WEIGHTS } from "./decision.js";
import { SITE_PROBE_VERSION } from "@reamplify/probes/site-version";
import { toLibraryItem } from "./libraryItems.js";
import { FLOOR, MIN_SHARE, rank } from "./rows.js";
import { readRepository, runLabEvaluation } from "./pipeline.js";
import type { ProbeFn } from "./requirements.js";
import type { LabRepo } from "./repo.js";
import { labScores, type LabReport, type LabEvaluation, type LabScores, type LabSubmission, type LabSyncRun, type SubmissionQuery } from "./types.js";

export interface LabServiceDeps {
  repo: LabRepo;
  model: () => ModelPort | null;
  /** Documented observations from the shared library that relate to this text. The independent evidence base. */
  independentRecords: (text: string) => Promise<ProblemRecord[]>;
  fetchSubmissions: () => Promise<BuilderSubmission[]>;
  linkedArticle?: (contentId: string) => Promise<string>;
  /** ReAmplify's own entry, evaluated with the same pipeline. Returns null when it cannot be built. */
  selfSubmission?: () => Promise<BuilderSubmission | null>;
  repoProvider?: (url: string) => Promise<RepoHandle>;
  probe?: ProbeFn;
  now?: () => Date;
  maxModelCalls?: number;
  /** Web search for the independent-confirmation row. Absent or null: that row is left out as our limit. */
  search?: WebSearchPort | null;
  fetchPage?: (url: string) => Promise<RawRecord>;
  /** The check queue. Its site-check history feeds the working-deployment row. Absent: that row is left out as our limit. */
  probes?: JobQueue;
  /** The shared library. After each sync every listed entry's problem is filed in it under the source "livelab". Absent: nothing is filed. */
  corpus?: { upsertMany(items: CorpusItem[]): Promise<number> };
  /** A finished evaluation with the same submission content, rubric and engine is reused for this long without even re-reading the repository. */
  freshForMs?: number;
}

export const SELF_ID = "reamplify-self";
/** An entry left incomplete by our own limits is tried again this many times at most, then its best result stands. */
export const MAX_RETRIES = 4;
/** Added to a result that was kept because a later run of the same content covered less. That later run still counts as an attempt. */
export const KEPT_NOTE = "A later run covered less of the weight because of our own limits, so this earlier, more complete result stands.";
const LOST_AFTER_MS = 15 * 60_000;
const DAY = 24 * 60 * 60_000;

export class LabError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409 | 429 | 503, readonly code: string, message: string, readonly retryable = false) {
    super(message);
  }
}

async function contentHash(s: BuilderSubmission): Promise<string> {
  return (await sha256Hex(canonicalJson({ t: s.title, d: s.description, g: s.githubUrl, l: s.liveUrl, v: s.videoUrl, c: [...s.categories].sort() }))).slice(0, 32);
}

export class LabService {
  private syncing: Promise<LabSyncRun> | null = null;
  private readonly running = new Map<string, Promise<void>>();
  /** Ranking built from every newest report is kept 60 s in this process; any save or rescore here clears it. */
  private rankingCache: { at: number; value: Awaited<ReturnType<LabService["buildRanking"]>> } | null = null;
  constructor(private readonly d: LabServiceDeps) {}
  private now() { return (this.d.now ?? (() => new Date()))(); }

  /** Marks an evaluation that has been running far longer than any real run as lost, so nobody waits for it forever. */
  private async settle(e: LabEvaluation): Promise<LabEvaluation> {
    if ((e.status === "running" || e.status === "queued") && !this.running.has(e.id) && this.now().getTime() - new Date(e.startedAt ?? e.requestedAt).getTime() > LOST_AFTER_MS) {
      const lost: LabEvaluation = { ...e, status: "lost", finishedAt: this.now().toISOString(), stage: null, error: { code: "lost", message: "The run stopped without finishing, usually because the server restarted. Start it again.", retryable: true } };
      await this.d.repo.putEvaluation(lost);
      return lost;
    }
    return e;
  }

  // ---------------- submissions
  async upsertFromSource(raw: BuilderSubmission, source: LabSubmission["source"], seenAt: string): Promise<"added" | "updated" | "unchanged"> {
    const hash = await contentHash(raw);
    const prior = await this.d.repo.getSubmission(raw.id);
    if (prior && prior.contentHash === hash && !prior.removed) {
      await this.d.repo.upsertSubmission({ ...prior, lastSeenAt: seenAt });
      return "unchanged";
    }
    const next: LabSubmission = {
      ...raw, source, contentHash: hash,
      firstSeenAt: prior?.firstSeenAt ?? seenAt, lastSeenAt: seenAt,
      contentChangedAt: prior && prior.contentHash === hash ? prior.contentChangedAt : seenAt,
      removed: false,
    };
    await this.d.repo.upsertSubmission(next);
    return prior ? "updated" : "added";
  }

  /** Files each listed entry's problem statement in the shared library as a "livelab" item. Idempotent: an item is keyed by the entry. */
  private async fileInLibrary(list: BuilderSubmission[], at: string): Promise<void> {
    if (!this.d.corpus) return;
    const items: CorpusItem[] = [];
    for (const s of list) { const i = await toLibraryItem(s, at); if (i) items.push(i); }
    for (let i = 0; i < items.length; i += 100) await this.d.corpus.upsertMany(items.slice(i, i + 100));
  }
  /** Incremental: unchanged submissions keep their content date; changed ones get a new one; ones no longer listed are marked removed, never deleted. */
  sync(trigger: LabSyncRun["trigger"]): Promise<LabSyncRun> {
    if (this.syncing) return this.syncing;
    const run = async (): Promise<LabSyncRun> => {
      const started = this.now().toISOString();
      const r: LabSyncRun = { id: `sync_${(await sha256Hex(started + Math.random())).slice(0, 16)}`, startedAt: started, finishedAt: null, status: "running", trigger, fetched: 0, added: 0, updated: 0, unchanged: 0, removed: 0, error: null };
      await this.d.repo.putSyncRun(r);
      try {
        const list = await this.d.fetchSubmissions();
        r.fetched = list.length;
        const seen = new Set<string>();
        for (const s of list) {
          seen.add(s.id);
          r[await this.upsertFromSource(s, "builder-center", started)]++;
        }
        // Only a complete, non-empty listing may mark anything removed: an empty or failed read must never wipe the list.
        if (list.length > 0) {
          for (const id of await this.d.repo.allSubmissionIds()) {
            if (seen.has(id) || id === SELF_ID) continue;
            const s = await this.d.repo.getSubmission(id);
            if (s && !s.removed && s.source === "builder-center") { await this.d.repo.upsertSubmission({ ...s, removed: true }); r.removed++; }
          }
        }
        await this.fileInLibrary(list, started).catch(() => undefined);
        await this.ensureSelf().catch(() => undefined);
        Object.assign(r, { status: "done", finishedAt: this.now().toISOString() });
      } catch (e) {
        Object.assign(r, { status: "failed", finishedAt: this.now().toISOString(), error: e instanceof Error ? e.message.slice(0, 300) : String(e) });
      }
      await this.d.repo.putSyncRun(r);
      return r;
    };
    this.syncing = run().finally(() => { this.syncing = null; });
    return this.syncing;
  }

  /** ReAmplify's own entry, kept current from its public repository. */
  async ensureSelf(): Promise<LabSubmission | undefined> {
    if (!this.d.selfSubmission) return undefined;
    const raw = await this.d.selfSubmission();
    if (!raw) return undefined;
    await this.upsertFromSource({ ...raw, id: SELF_ID }, "self", this.now().toISOString());
    return this.d.repo.getSubmission(SELF_ID);
  }

  async getSubmission(id: string): Promise<LabSubmission> {
    let s = await this.d.repo.getSubmission(id);
    if (!s && id === SELF_ID) s = await this.ensureSelf();
    if (!s) throw new LabError(404, "not_found", "No submission with this id.");
    return s;
  }

  // ---------------- site checks and decisions
  /** Every site check of this live URL, oldest first. A failed read never fails the caller: no history means the row is left out as ours. */
  private async siteHistory(liveUrl: string | null): Promise<Job[]> {
    const url = firstWebLink(liveUrl);
    if (!url || !this.d.probes) return [];
    try { return await this.d.probes.history("site", siteDedupeKey(url)); } catch { return []; }
  }
  private latestSiteFacts(history: readonly Job[]): ProbeFact[] | undefined {
    const done = history.filter((j) => j.status === "done").map((j) => (j.result as { run?: ProbeRun } | null)?.run).filter((r): r is ProbeRun => Boolean(r?.facts));
    return done.length ? done[done.length - 1]!.facts : undefined;
  }
  private async decisionFor(report: LabReport, s: LabSubmission) {
    return composeLabDecision(report, s, await this.siteHistory(s.liveUrl), this.now());
  }
  /**
   * Recomputes the decision of the newest finished evaluation (of one submission, or of every one) from the stored rows and the CURRENT
   * site-check history. No model is called, nothing is downloaded. Reports without stored rows (before lab-4) are counted and skipped.
   */
  async rescore(submissionId?: string): Promise<{ rescored: number; skippedNoRows: number }> {
    if (submissionId) await this.getSubmission(submissionId);
    let rescored = 0, skippedNoRows = 0;
    for (const { submission, evaluation } of await this.d.repo.rankingRows()) {
      if (submissionId && submission.id !== submissionId) continue;
      const report = evaluation.report;
      const decision = report ? await this.decisionFor(report, submission) : null;
      if (!report || !decision) { skippedNoRows++; continue; }
      await this.d.repo.putEvaluation({ ...evaluation, report: { ...report, decision } });
      this.rankingCache = null;
      rescored++;
    }
    return { rescored, skippedNoRows };
  }
  /** The public top list: ranked entries by score, then share examined, then earlier publication. No engagement figures anywhere. */
  async ranking(limit = 100) {
    const t = this.now().getTime();
    if (!this.rankingCache || t - this.rankingCache.at >= 60_000 || t < this.rankingCache.at) this.rankingCache = { at: t, value: await this.buildRanking() };
    const v = this.rankingCache.value;
    return { ...v, ranked: v.ranked.slice(0, limit) };
  }
  private async buildRanking() {
    const limit = 100;
    const rows = await this.d.repo.rankingRows();
    const scored = rows.flatMap(({ submission: s, evaluation: e }) => (e.report?.decision ? [{ id: s.id, s, decision: e.report.decision, publishedAt: s.publishedAt }] : []));
    const { ranked, unranked } = rank(scored);
    return {
      label: "AI result, not criticism of any team; not an AWS ranking",
      asOf: this.now().toISOString(),
      ranked: ranked.slice(0, limit).map((r) => ({
        position: r.position, submissionId: r.s.id, title: r.s.title, author: r.s.authorName, categories: r.s.categories, projectUrl: r.s.projectUrl,
        score: r.decision.score, sharePercent: Math.round(r.decision.share * 100),
        rows: r.decision.rows.map((x) => ({ id: x.id, label: x.label, kind: x.kind, score: x.score })),
      })),
      rankedTotal: ranked.length,
      thin: unranked.length,
      notScored: Math.max(0, (await this.d.repo.stats()).submissions - scored.length),
      method: {
        floor: FLOOR, minShare: MIN_SHARE,
        order: "Higher score first. On a tie, the entry with more of its rows examined. Then the earlier publication.",
        score: "Points earned divided by the weight of the rows examined, times 100, rounded to a whole number.",
        floorRule: `A row the team left empty (a private repository, a dead deployed link after two checks 1 hour apart) counts ${FLOOR} out of 10. A login wall with no way in for an AI scorer, seen in two checks 1 hour apart, also counts ${FLOOR}; seen once, the whole working-deployment row is left out. A row our own check could not finish is left out, not charged.`,
        siteWeights: { status: "proposal, not agreed by anyone", weights: { ...SITE_WEIGHTS, flow: FLOW_WEIGHT } },
        thinRule: `An entry is ranked only when its examined rows cover at least ${Math.round(MIN_SHARE * 100)}% of the weight that applies now.`,
      },
    };
  }
  /**
   * Asks the check queue for a site check of every live URL. A result younger than 1 hour is reused; otherwise a fresh check is requested,
   * so the history gets a second result at least 1 hour after the first (a dead link needs two failures that far apart).
   */
  async enqueueSiteChecks(): Promise<{ queued: number; alreadyRunning: number; reused: number; noLiveUrl: number }> {
    const q = this.d.probes;
    if (!q) throw new LabError(503, "probes_unavailable", "No check queue is configured on this server.", true);
    const out = { queued: 0, alreadyRunning: 0, reused: 0, noLiveUrl: 0 };
    for (const id of await this.d.repo.allSubmissionIds()) {
      const s = await this.d.repo.getSubmission(id);
      if (!s || s.removed) continue;
      const url = firstWebLink(s.liveUrl);
      if (!url) { out.noLiveUrl++; continue; }
      const key = siteDedupeKey(url);
      const newest = (await q.history("site", key)).filter((j) => j.status === "done").pop();
      const newestVersion = (newest?.result as { run?: { probeVersion?: string } } | null | undefined)?.run?.probeVersion;
      // Fresh = younger than 1 hour AND made by the current probe version, so a result of an older probe is never reused.
      const fresh = newest !== undefined && newestVersion === SITE_PROBE_VERSION && this.now().getTime() - new Date(newest.updatedAt).getTime() < 60 * 60_000;
      const r = await q.enqueue("site", key, { url, writeUp: s.description.slice(0, 12000), repoUrl: s.githubUrl }, { reuseDone: fresh });
      if (r.reused === "running") out.alreadyRunning++; else if (r.reused === "done") out.reused++; else out.queued++;
    }
    return out;
  }
  // ---------------- evaluations
  private quickKey(s: LabSubmission) { return `${s.contentHash}|${labRubric().id}@${labRubric().version}|${LAB_ENGINE_VERSION}`; }
  private async fullKey(s: LabSubmission, repoHash: string | null) { return (await sha256Hex(`${this.quickKey(s)}|${repoHash ?? "no-repo"}`)).slice(0, 32); }

  /**
   * Returns the evaluation to show for this request:
   * - a running one for the same submission (duplicate jobs are never started),
   * - a fresh finished one with identical inputs (no inference, no download),
   * - otherwise a new queued job. `limit` is consulted only before a new job.
   */
  async requestEvaluation(id: string, o: { force?: boolean; limit?: () => Promise<{ code: string; error: string } | null> } = {}): Promise<{ evaluation: LabEvaluation; reused: "running" | "cached" | "new" }> {
    const s = await this.getSubmission(id);
    const active = await this.d.repo.findActive(s.id);
    if (active) {
      const settled = await this.settle(active);
      if (settled.status === "queued" || settled.status === "running") return { evaluation: settled, reused: "running" };
    }
    if (!o.force) {
      const latest = (await this.d.repo.evaluationsFor(s.id)).find((e) => e.status === "done");
      const sameInputs = latest && latest.inputs.contentHash === s.contentHash && latest.inputs.rubricVersion === labRubric().version && latest.inputs.engineVersion === LAB_ENGINE_VERSION;
      if (latest && sameInputs && this.now().getTime() - new Date(latest.finishedAt ?? 0).getTime() < (this.d.freshForMs ?? DAY)) return { evaluation: latest, reused: "cached" };
    }
    if (!this.d.model()) throw new LabError(503, "model_unavailable", "No language model is configured, so a new evaluation cannot run. Finished evaluations can still be read.", true);
    const refused = o.limit ? await o.limit() : null;
    if (refused) throw new LabError(429, refused.code, refused.error);
    const at = this.now().toISOString();
    const ev: LabEvaluation = {
      id: `lev_${(await sha256Hex(`${s.id}|${at}|${Math.random()}`)).slice(0, 20)}`,
      submissionId: s.id, status: "queued", cacheKey: "pending",
      inputs: { contentHash: s.contentHash, repoHash: null, rubricId: labRubric().id, rubricVersion: labRubric().version, engineVersion: LAB_ENGINE_VERSION },
      requestedAt: at, startedAt: null, finishedAt: null, stage: "Queued", error: null, report: null,
    };
    try {
      await this.d.repo.putEvaluation(ev);
    } catch (e) {
      // the database's one-active-job-per-submission index: someone else started it a moment ago
      const again = await this.d.repo.findActive(s.id);
      if (again) return { evaluation: again, reused: "running" };
      throw e;
    }
    const p = this.execute(s, ev).finally(() => this.running.delete(ev.id));
    this.running.set(ev.id, p);
    return { evaluation: ev, reused: "new" };
  }

  /** Waits for a run started by this process. For tests and for the request that started a run. */
  async whenSettled(evaluationId: string): Promise<void> { await this.running.get(evaluationId); }

  private async execute(s: LabSubmission, ev: LabEvaluation): Promise<void> {
    let cur: LabEvaluation = { ...ev, status: "running", startedAt: this.now().toISOString(), stage: "Reading the repository" };
    const save = async (patch: Partial<LabEvaluation>) => { cur = { ...cur, ...patch }; this.rankingCache = null; await this.d.repo.putEvaluation(cur).catch(() => undefined); };
    await save({});
    const repo = await readRepository(s.githubUrl, this.d.repoProvider);
    try {
      const key = await this.fullKey(s, repo.hash);
      await save({ cacheKey: key, inputs: { ...cur.inputs, repoHash: repo.hash } });
      const same = await this.d.repo.findDone(key);
      // identical inputs are reused, except a result a later run can complete: reusing that one would repeat the same gap for ever
      if (same?.report && !(same.report.decision && isIncomplete(same.report.decision))) {
        // identical inputs were evaluated before: reuse the report, no model calls
        const reused: LabReport = { ...same.report, reusedFrom: same.id };
        const dec = await this.decisionFor(reused, s);
        await save({ status: "done", stage: null, finishedAt: this.now().toISOString(), report: dec ? { ...reused, decision: dec } : reused });
        return;
      }
      const model = this.d.model();
      if (!model) throw new LabError(503, "model_unavailable", "No language model is configured.", true);
      const history = await this.siteHistory(s.liveUrl);
      const siteFacts = this.latestSiteFacts(history);
      // The search depends only on the write-up, so a finished one for the same content is reused and costs no search credits.
      const priorSearch = (await this.d.repo.evaluationsFor(s.id)).find((e) => e.status === "done" && e.inputs.contentHash === s.contentHash && e.report?.rows?.search && e.report.rows.search.status !== "failed")?.report?.rows?.search;
      const report = await runLabEvaluation(
        { model, ...(priorSearch ? { priorSearch } : {}), ...(siteFacts ? { siteFacts } : {}), independentRecords: await this.d.independentRecords(`${s.title}\n${s.description.slice(0, 600)}`).catch(() => []), ...(this.d.probe ? { probe: this.d.probe } : {}), ...(this.d.linkedArticle ? { linkedArticle: this.d.linkedArticle } : {}), ...(this.d.search !== undefined ? { search: this.d.search } : {}), ...(this.d.fetchPage ? { fetchPage: this.d.fetchPage } : {}), maxModelCalls: this.d.maxModelCalls ?? 60, now: this.now(), onStage: (stage) => void save({ stage }) },
        s, repo,
      );
      const decision = composeLabDecision(report, s, history, this.now());
      // A run cut short by our own limits (a search quota, a model that answered badly) must not replace a complete one for the same content.
      const best = decision && hasOurGaps(decision) ? await this.bestEarlier(s, cur.id, decision) : null;
      if (best?.report) {
        const kept: LabReport = { ...best.report, reusedFrom: best.id, warnings: [...best.report.warnings, KEPT_NOTE] };
        const dec = await this.decisionFor(kept, s);
        await save({ status: "done", stage: null, finishedAt: this.now().toISOString(), report: dec ? { ...kept, decision: dec } : kept });
        return;
      }
      await save({ status: "done", stage: null, finishedAt: this.now().toISOString(), report: decision ? { ...report, decision } : report });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const code = e instanceof LabError ? e.code : /All models failed|Budget/i.test(msg) ? "model_unavailable" : "run_failed";
      await save({ status: "failed", stage: null, finishedAt: this.now().toISOString(), error: { code, message: code === "model_unavailable" ? "The language model did not answer. Nothing was scored. Retry in a minute." : `The evaluation failed: ${msg.slice(0, 200)}`, retryable: true } });
    } finally {
      await repo.handle?.cleanup().catch(() => undefined);
    }
  }

  /**
   * What still needs a review, in order: entries never reviewed, entries whose write-up changed since, and entries whose best result left
   * a row out for a reason a later run can get past (a search quota, a throttle, a failed read). An entry whose best result is complete is
   * never listed, and one that stayed incomplete after MAX_RETRIES real runs is left alone with its best result.
   */
  async reviewQueue(): Promise<{ counts: { new: number; changed: number; incomplete: number; gaveUp: number; total: number }; items: { id: string; title: string; why: "new" | "changed" | "incomplete"; attempts: number }[] }> {
    const items: { id: string; title: string; why: "new" | "changed" | "incomplete"; attempts: number }[] = [];
    const counts = { new: 0, changed: 0, incomplete: 0, gaveUp: 0, total: 0 };
    for (const id of await this.d.repo.allSubmissionIds()) {
      const s = await this.d.repo.getSubmission(id);
      if (!s || s.removed) continue;
      counts.total++;
      const done = (await this.d.repo.evaluationsFor(id)).filter((e) => e.status === "done" && e.report);
      if (!done.length) { items.push({ id, title: s.title, why: "new", attempts: 0 }); counts.new++; continue; }
      const same = done.filter((e) => e.inputs.contentHash === s.contentHash && e.inputs.engineVersion === LAB_ENGINE_VERSION && e.report?.decision);
      if (!same.length) { items.push({ id, title: s.title, why: "changed", attempts: 0 }); counts.changed++; continue; }
      // Each result is judged by its decision under the CURRENT rules: a decision stored before a rule existed (for example before a row
      // could say it is worth another try) must not make an incomplete entry look complete.
      const now = await Promise.all(same.map(async (e) => ({ e, d: (await this.decisionFor(e.report!, s)) ?? e.report!.decision! })));
      const best = now.reduce((a, b) => (b.d.share > a.d.share ? b : a));
      if (!isIncomplete(best.d)) continue;
      // A real run counts as an attempt even when its worse result was replaced by the earlier, more complete one (KEPT_NOTE).
      const attempts = now.filter((x) => (!x.e.report!.reusedFrom || x.e.report!.warnings.includes(KEPT_NOTE)) && isIncomplete(x.d)).length;
      if (attempts >= MAX_RETRIES) { counts.gaveUp++; continue; }
      items.push({ id, title: s.title, why: "incomplete", attempts }); counts.incomplete++;
    }
    return { counts, items };
  }
  /** The finished evaluation of the same content and engine that examined strictly more of the weight than `than`, if any. */
  private async bestEarlier(s: LabSubmission, exceptId: string, than: { share: number }): Promise<LabEvaluation | null> {
    let best: LabEvaluation | null = null;
    for (const e of await this.d.repo.evaluationsFor(s.id)) {
      const d = e.report?.decision;
      if (e.id === exceptId || e.status !== "done" || !d || e.inputs.contentHash !== s.contentHash || e.inputs.engineVersion !== LAB_ENGINE_VERSION) continue;
      if (!moreComplete(than, d) && (!best || d.share > best.report!.decision!.share)) best = e;
    }
    return best;
  }
  /**
   * Puts back the most complete finished result wherever the newest one examined less of the weight for the same content, which happened when
   * runs were cut short by a search quota. Writes a new finished evaluation that points at the one it restores. No model is called.
   */
  async restoreComplete(): Promise<{ checked: number; restored: number }> {
    let checked = 0, restored = 0;
    for (const id of await this.d.repo.allSubmissionIds()) {
      const s = await this.d.repo.getSubmission(id);
      if (!s || s.removed) continue;
      const evals = (await this.d.repo.evaluationsFor(id)).filter((e) => e.status === "done" && e.report?.decision);
      const newest = evals[0];
      if (!newest?.report?.decision) continue;
      checked++;
      const best = await this.bestEarlier(s, newest.id, newest.report.decision);
      if (!best?.report) continue;
      const at = this.now().toISOString();
      const kept: LabReport = { ...best.report, reusedFrom: best.id, warnings: [...best.report.warnings, KEPT_NOTE] };
      const dec = await this.decisionFor(kept, s);
      await this.d.repo.putEvaluation({ ...newest, id: `lev_${(await sha256Hex(`${id}|${at}|restore`)).slice(0, 20)}`, requestedAt: at, startedAt: at, finishedAt: at, cacheKey: best.cacheKey, inputs: best.inputs, report: dec ? { ...kept, decision: dec } : kept });
      restored++;
    }
    this.rankingCache = null;
    return { checked, restored };
  }
  async getEvaluation(id: string): Promise<LabEvaluation> {
    const e = await this.d.repo.getEvaluation(id);
    if (!e) throw new LabError(404, "not_found", "No evaluation with this id.");
    return this.settle(e);
  }
  async history(submissionId: string) {
    await this.getSubmission(submissionId);
    return Promise.all((await this.d.repo.evaluationsFor(submissionId)).map((e) => this.settle(e)));
  }
  query(q: SubmissionQuery) { return this.d.repo.querySubmissions(q); }

  /** The newest finished evaluation for a submission id, or the evaluation with this id. */
  private async resolveDone(ref: string): Promise<LabEvaluation> {
    if (ref.startsWith("lev_")) {
      const e = await this.getEvaluation(ref);
      if (e.status !== "done" || !e.report) throw new LabError(409, "not_finished", `Evaluation ${ref} has not finished.`);
      return e;
    }
    const done = (await this.d.repo.evaluationsFor(ref)).find((e) => e.status === "done" && e.report);
    if (!done) throw new LabError(409, "not_evaluated", `Submission ${ref} has no finished evaluation yet.`);
    return done;
  }

  /** What-if weights: the same assessments and evidence, recomputed under other weights. Nothing is stored and no model is called. */
  async simulate(ref: string, weights: Record<string, number>): Promise<{ evaluationId: string; original: LabScores; simulated: LabScores; weights: Record<string, number>; note: string }> {
    const e = await this.resolveDone(ref);
    const base = labRubric();
    const unknown = Object.keys(weights).filter((k) => !base.criteria.some((c) => c.id === k));
    if (unknown.length) throw new LabError(400, "unknown_criterion", `Unknown criterion: ${unknown.join(", ")}.`);
    const crit = base.criteria.map((c) => ({ ...c, weight: weights[c.id] ?? c.weight })).filter((c) => c.weight > 0);
    if (crit.length === 0) throw new LabError(400, "no_weight", "At least one criterion needs a weight above zero.");
    const total = crit.reduce((a, c) => a + c.weight, 0);
    const scale = total / base.totalWeight;
    const rubric = parseRubric({ ...base, version: base.version, totalWeight: total, criteria: crit, thresholds: { ...base.thresholds, qualify: base.thresholds.qualify * scale, reject: base.thresholds.reject * scale }, notes: "What-if weights set by a visitor. Not the Lab's own weights." });
    const kept = new Set(crit.map((c) => c.id));
    const evidence = e.report!.evidence.map((x) => x.evidence);
    const simulated = labScores(await evaluateRubric(rubric, e.report!.assessments.filter((a) => kept.has(a.criterionId)), evidence));
    return { evaluationId: e.id, original: e.report!.scores, simulated, weights: Object.fromEntries(crit.map((c) => [c.id, c.weight])), note: "Recomputed from the same evidence under the weights given. The Lab rows and their weights are ReAmplify's, not AWS's. Nothing was stored." };
  }

  /** Side by side. Deliberately no winner: the two reports are shown together, and a person compares them. */
  async compare(a: string, b: string) {
    const [ea, eb] = [await this.resolveDone(a), await this.resolveDone(b)];
    const [sa, sb] = [await this.getSubmission(ea.submissionId), await this.getSubmission(eb.submissionId)];
    const side = (e: LabEvaluation, s: LabSubmission) => ({
      evaluationId: e.id, submissionId: s.id, title: s.title, author: s.authorName, projectUrl: s.projectUrl, finishedAt: e.finishedAt,
      score: e.report!.decision?.score ?? null, ranked: e.report!.decision?.ranked ?? null,
      recommendation: e.report!.recommendation.recommendation,
      claims: Object.fromEntries((["supported", "partially_supported", "contradicted", "unverifiable"] as const).map((k) => [k, e.report!.claims.filter((c) => c.status === k).length])),
    });
    const criteria = labRubric().criteria.map((c) => {
      const pick = (e: LabEvaluation) => { const r = e.report!.scores.criteria.find((x) => x.criterionId === c.id); return r ? { status: r.status, score: r.score ?? null, points: r.points ?? null } : null; };
      return { criterionId: c.id, name: c.name, weight: c.weight, a: pick(ea), b: pick(eb) };
    });
    const requirements = LAB_REQUIREMENTS.map((r) => ({ id: r.id, label: r.label, official: r.official, a: ea.report!.requirements.find((x) => x.id === r.id)?.status ?? "not_checked", b: eb.report!.requirements.find((x) => x.id === r.id)?.status ?? "not_checked" }));
    return { label: ea.report!.label, note: "Shown side by side for a person to compare. ReAmplify does not pick a winner.", a: side(ea, sa), b: side(eb, sb), criteria, requirements };
  }

  async overview() {
    const [stats, sync, recent] = [await this.d.repo.stats(), await this.d.repo.latestSyncRun(), await this.d.repo.latestDoneReports(200)];
    // requirement figures from the latest finished evaluation of each evaluated submission only
    const latestBySub = new Map<string, LabEvaluation>();
    for (const e of recent) if (!latestBySub.has(e.submissionId)) latestBySub.set(e.submissionId, e);
    const requirements = LAB_REQUIREMENTS.map((r) => {
      const counts = { met: 0, not_met: 0, unknown: 0, not_checked: 0 };
      for (const e of latestBySub.values()) counts[e.report?.requirements.find((x) => x.id === r.id)?.status ?? "not_checked"]++;
      return { id: r.id, label: r.label, official: r.official, ...counts };
    });
    return {
      label: "Independent ReAmplify evaluations made by AI from public material. Not an AWS ranking, not a prediction of results, and not a criticism of any team.",
      competition: { ...LAB_COMPETITION, criteria: labRows().map((r) => ({ id: r.id, name: r.label, weight: r.weight, official: false, paused: r.paused === true })), officialCriteriaReference: OFFICIAL_CRITERIA.map((c) => ({ id: c.id, name: c.name, weight: c.weight })), thresholdsNote: labRubric().notes },
      stats,
      requirementsAcrossEvaluated: { basedOn: latestBySub.size, items: requirements },
      lastSync: sync ?? null,
      recentEvaluations: [...latestBySub.values()].slice(0, 10).map((e) => ({ evaluationId: e.id, submissionId: e.submissionId, finishedAt: e.finishedAt, score: e.report?.decision?.score ?? null, ranked: e.report?.decision?.ranked ?? null })),
      engagementNote: "Likes, comments and views are not collected and play no part in any evaluation.",
    };
  }
}
