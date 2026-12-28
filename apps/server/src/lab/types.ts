import type { BuilderSubmission } from "@reamplify/ingest";
import type { CriterionAssessment, Evidence, RubricResult, EvaluatorRecommendation } from "@reamplify/core";
import type { Evaluation, RepoAccess } from "../types.js";
import type { LabRequirementId } from "./competition.js";
import type { Decision, RowOutcome } from "./rows.js";
import type { SearchRecord } from "./search.js";

/** A stored submission. Engagement figures (likes, comments, views) are never stored. */
export interface LabSubmission extends BuilderSubmission {
  source: "builder-center" | "self";
  /** sha256 of the fields an evaluation reads. A change means a stored evaluation may be out of date. */
  contentHash: string;
  firstSeenAt: string;
  lastSeenAt: string;
  /** When the content hash last changed. */
  contentChangedAt: string;
  /** True when a complete sync no longer lists it. Kept, never deleted, so history stays readable. */
  removed: boolean;
}

export type RequirementStatus = "met" | "not_met" | "unknown" | "not_checked";
export interface RequirementCheck {
  id: LabRequirementId;
  label: string;
  /** False for a check ReAmplify adds that is not an official requirement. */
  official: boolean;
  status: RequirementStatus;
  /** What was observed, in one or two sentences. */
  detail: string;
  /** Exact quotes or file paths that back the status. Empty when nothing could be read. */
  evidence: string[];
  method: "link-check" | "repository-read" | "text-analysis" | "model-reading" | "submission-metadata";
}

export type ClaimStatus = "supported" | "partially_supported" | "contradicted" | "unverifiable";
export interface LabClaim {
  claim: string;
  /** The exact words in the write-up the claim was taken from. */
  quote: string;
  status: ClaimStatus;
  detail: string;
  filesExamined: string[];
}

export type LabScores = Omit<RubricResult, "verdict" | "reasoning">;
/** Removes the threshold verdict and its reasoning from an engine result. */
export function labScores(r: RubricResult): LabScores {
  const { verdict: _verdict, reasoning: _reasoning, ...rest } = r;
  return rest;
}

/** Job and evaluation lifecycle. See docs/LIVE_LAB.md. */
export type LabEvaluationStatus = "queued" | "running" | "done" | "failed" | "lost";

export interface LabEvaluation {
  id: string;
  submissionId: string;
  status: LabEvaluationStatus;
  /** Which inputs this evaluation used. Same key = same inputs = the cached result is reused. */
  cacheKey: string;
  inputs: { contentHash: string; repoHash: string | null; rubricId: string; rubricVersion: number; engineVersion: string };
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** Free text progress for a running job, such as "Reading the repository". */
  stage: string | null;
  error: { code: string; message: string; retryable: boolean } | null;
  report: LabReport | null;
}

export interface LabReport {
  label: string;
  rubric: { id: string; version: number; official: boolean; notes: string };
  /**
   * The engine's scores WITHOUT its verdict and verdict reasoning. In the Lab a verdict would rest on ReAmplify's assumed thresholds and
   * read as a prediction about another team's entry, so it is removed. The range, coverage and per-criterion results remain.
   */
  scores: LabScores;
  /** The engine's criterion assessments, kept so what-if weights can be recomputed without the model. */
  assessments: CriterionAssessment[];
  /** Set when this report was copied from an earlier evaluation with exactly the same inputs. */
  reusedFrom?: string;
  requirements: RequirementCheck[];
  claims: LabClaim[];
  recommendation: EvaluatorRecommendation;
  repoAccess: Evaluation["repoAccess"];
  repo: Evaluation["repo"];
  technology: Evaluation["technology"];
  /** Every source the scores cite, with where it came from and when. */
  provenance: { id: string; name: string; url?: string; accessMethod: string; retrievedAt: string; contentHash: string; selfReported: boolean }[];
  /** Every quoted passage, verified word for word in its source, and the criterion whose assessment cites it (null when none does). */
  evidence: { evidence: Evidence; criterionId: string | null; countsAsEvidence: boolean }[];
  /** Instruction-like text found inside the submission. It was treated as data and changed nothing. */
  injectionAttempts: { where: string; text: string }[];
  modelsUsed: string[];
  warnings: string[];
  limits: string[];
  /** Model calls and tokens this evaluation used, as counted by the budget wrapper. Tokens are 0 when a provider does not report them. */
  usage?: { modelCalls: number; inputTokens: number; outputTokens: number };
  /**
   * Row outcomes stored BEFORE the site row is added, so a rescore from new probe results needs no model. Absent on reports made before lab-4.
   * judged: the five model-judged rows by id (repository gates already applied). search: the independent-confirmation record.
   */
  rows?: { judged: Record<string, RowOutcome>; search: SearchRecord; repoAccessStatus: RepoAccess["status"] };
  /** The Lab decision at the time the report was written, composed with the site history then known. Recomputed on read when probes change. */
  decision?: Decision;
}

export interface LabSyncRun {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "done" | "failed";
  trigger: "manual" | "scheduled";
  fetched: number;
  added: number;
  updated: number;
  unchanged: number;
  removed: number;
  error: string | null;
}

export interface SubmissionQuery {
  q?: string;
  category?: string;
  evaluated?: "yes" | "no";
  hasRepo?: boolean;
  hasLive?: boolean;
  hasVideo?: boolean;
  includeRemoved?: boolean;
  sort?: "published_desc" | "published_asc" | "title" | "recently_changed" | "recently_evaluated";
  page: number;
  pageSize: number;
}
