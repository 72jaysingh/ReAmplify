import { canonicalJson, evaluateRubric, parseRubric, sha256Hex, type ProblemRecord } from "@reamplify/core";
import type { ModelPort } from "@reamplify/agents";
import type { BuilderSubmission } from "@reamplify/ingest";
import type { RepoHandle } from "../evaluate.js";
import { LAB_COMPETITION, LAB_ENGINE_VERSION, LAB_REQUIREMENTS, labRubric } from "./competition.js";
import { readRepository, runLabEvaluation } from "./pipeline.js";
import type { ProbeFn } from "./requirements.js";
import type { LabRepo } from "./repo.js";
import { labScores, type LabEvaluation, type LabScores, type LabSubmission, type LabSyncRun, type SubmissionQuery } from "./types.js";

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
  /** A finished evaluation with the same submission content, rubric and engine is reused for this long without even re-reading the repository. */
  freshForMs?: number;
}

export const SELF_ID = "reamplify-self";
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
    const save = async (patch: Partial<LabEvaluation>) => { cur = { ...cur, ...patch }; await this.d.repo.putEvaluation(cur).catch(() => undefined); };
    await save({});
    const repo = await readRepository(s.githubUrl, this.d.repoProvider);
    try {
      const key = await this.fullKey(s, repo.hash);
      await save({ cacheKey: key, inputs: { ...cur.inputs, repoHash: repo.hash } });
      const same = await this.d.repo.findDone(key);
      if (same?.report) {
        // identical inputs were evaluated before: reuse the report, no model calls
        await save({ status: "done", stage: null, finishedAt: this.now().toISOString(), report: { ...same.report, reusedFrom: same.id } });
        return;
      }
      const model = this.d.model();
      if (!model) throw new LabError(503, "model_unavailable", "No language model is configured.", true);
      const report = await runLabEvaluation(
        { model, independentRecords: await this.d.independentRecords(`${s.title}\n${s.description.slice(0, 600)}`).catch(() => []), ...(this.d.probe ? { probe: this.d.probe } : {}), ...(this.d.linkedArticle ? { linkedArticle: this.d.linkedArticle } : {}), maxModelCalls: this.d.maxModelCalls ?? 60, now: this.now(), onStage: (stage) => void save({ stage }) },
        s, repo,
      );
      await save({ status: "done", stage: null, finishedAt: this.now().toISOString(), report });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const code = e instanceof LabError ? e.code : /All models failed|Budget/i.test(msg) ? "model_unavailable" : "run_failed";
      await save({ status: "failed", stage: null, finishedAt: this.now().toISOString(), error: { code, message: code === "model_unavailable" ? "The language model did not answer. Nothing was scored. Retry in a minute." : `The evaluation failed: ${msg.slice(0, 200)}`, retryable: true } });
    } finally {
      await repo.handle?.cleanup().catch(() => undefined);
    }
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
    const rubric = parseRubric({ ...base, version: base.version, totalWeight: total, criteria: crit, thresholds: { ...base.thresholds, qualify: base.thresholds.qualify * scale, reject: base.thresholds.reject * scale }, notes: "What-if weights set by a visitor. Not the official weights." });
    const kept = new Set(crit.map((c) => c.id));
    const evidence = e.report!.evidence.map((x) => x.evidence);
    const simulated = labScores(await evaluateRubric(rubric, e.report!.assessments.filter((a) => kept.has(a.criterionId)), evidence));
    return { evaluationId: e.id, original: e.report!.scores, simulated, weights: Object.fromEntries(crit.map((c) => [c.id, c.weight])), note: "Recomputed from the same evidence under the weights given. The official weights are 25% each. Nothing was stored." };
  }

  /** Side by side. Deliberately no winner: the two reports are shown together, and a person compares them. */
  async compare(a: string, b: string) {
    const [ea, eb] = [await this.resolveDone(a), await this.resolveDone(b)];
    const [sa, sb] = [await this.getSubmission(ea.submissionId), await this.getSubmission(eb.submissionId)];
    const side = (e: LabEvaluation, s: LabSubmission) => ({
      evaluationId: e.id, submissionId: s.id, title: s.title, author: s.authorName, projectUrl: s.projectUrl, finishedAt: e.finishedAt,
      range: { lower: e.report!.scores.lowerBound, upper: e.report!.scores.upperBound, coverage: e.report!.scores.coverage },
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
      competition: { ...LAB_COMPETITION, criteria: labRubric().criteria.map((c) => ({ id: c.id, name: c.name, weight: c.weight, official: true })), thresholdsNote: labRubric().notes },
      stats,
      requirementsAcrossEvaluated: { basedOn: latestBySub.size, items: requirements },
      lastSync: sync ?? null,
      recentEvaluations: [...latestBySub.values()].slice(0, 10).map((e) => ({ evaluationId: e.id, submissionId: e.submissionId, finishedAt: e.finishedAt, range: e.report ? { lower: e.report.scores.lowerBound, upper: e.report.scores.upperBound } : null })),
      engagementNote: "Likes, comments and views are not collected and play no part in any evaluation.",
    };
  }
}
