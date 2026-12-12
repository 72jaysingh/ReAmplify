import type { RubricResult } from "./evaluate.js";
import type { ArtifactAssessment, FindingStatus } from "./stage.js";
import type { TechFinding } from "./sponsor.js";

/**
 * Evaluator recommendations. There is deliberately no "reject" value:
 * the system recommends, a human decides.
 */
export const RECOMMENDATIONS = ["advance", "hold_for_review", "recommend_decline"] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];

export interface ImplementationFinding {
  feature: string;
  status: FindingStatus;
  detail: string;
}

export interface EvaluatorRecommendation {
  recommendation: Recommendation;
  /** Always true. Kept in the data so a UI or export cannot present a recommendation as final. */
  humanDecisionRequired: true;
  reasons: string[];
  reviewFlags: string[];
}

export interface EvaluationInputs {
  artifacts: ArtifactAssessment[];
  rubric: RubricResult;
  technology: TechFinding[];
  implementation: ImplementationFinding[];
}

/** Combines the three decision layers: eligibility and compliance, problem and solution quality, implementation verification. */
export function composeRecommendation(input: EvaluationInputs): EvaluatorRecommendation {
  const reasons: string[] = [];
  const reviewFlags: string[] = [];
  let decline = false;
  let hold = false;

  for (const a of input.artifacts) {
    if (a.eligibilityGap) {
      hold = true;
      reviewFlags.push(`Required artifact missing: ${a.artifact}. Check it is not an access or filing problem.`);
    }
  }

  for (const t of input.technology) {
    if (t.requiresHumanReview) reviewFlags.push(`${t.technology}: ${t.explanation}`);
    if (t.status === "confirmed_noncompliant") {
      decline = true;
      reasons.push(`${t.technology}: ${t.explanation}`);
    } else if (t.status === "unverified" || t.status === "partially_verified") {
      hold = true;
      reasons.push(`${t.technology} usage is ${t.status.replace("_", " ")}.`);
    }
  }

  for (const f of input.implementation) {
    if (f.status === "confirmed_noncompliant") {
      decline = true;
      reasons.push(`${f.feature}: ${f.detail}`);
    } else if (f.status === "unverified" || f.status === "partially_verified") {
      hold = true;
      reviewFlags.push(`${f.feature}: ${f.detail}`);
    }
  }

  switch (input.rubric.verdict) {
    case "Rejected":
      decline = true;
      reasons.push(...input.rubric.reasoning);
      break;
    case "Requires further investigation":
      hold = true;
      reasons.push(...input.rubric.reasoning);
      break;
    case "Qualified":
      reasons.push(...input.rubric.reasoning);
      break;
  }

  // A gap or ambiguity never produces a decline on its own. Decline needs positive evidence or a rubric rejection.
  const recommendation: Recommendation = decline ? "recommend_decline" : hold ? "hold_for_review" : "advance";
  return { recommendation, humanDecisionRequired: true, reasons, reviewFlags };
}

export interface HumanDecision {
  decidedBy: string;
  decision: "advance" | "decline" | "hold";
  reason: string;
  decidedAt: string;
}

export interface DecisionRecord {
  id: string;
  subjectId: string;
  rubricHash: string;
  rubricVersion: number;
  recommendation: EvaluatorRecommendation;
  humanDecision?: HumanDecision;
  /** True when the human decision differs from the recommendation. */
  overridden: boolean;
  appeals: Appeal[];
}

export interface Appeal {
  id: string;
  openedBy: string;
  openedAt: string;
  grounds: string;
  resolution?: { resolvedBy: string; outcome: "upheld" | "dismissed"; reason: string; resolvedAt: string };
}

export function openDecisionRecord(
  id: string,
  subjectId: string,
  rubric: Pick<RubricResult, "rubricHash" | "rubricVersion">,
  recommendation: EvaluatorRecommendation,
): DecisionRecord {
  return {
    id,
    subjectId,
    rubricHash: rubric.rubricHash,
    rubricVersion: rubric.rubricVersion,
    recommendation,
    overridden: false,
    appeals: [],
  };
}

const EXPECTED: Record<Recommendation, HumanDecision["decision"]> = {
  advance: "advance",
  hold_for_review: "hold",
  recommend_decline: "decline",
};

/** Records the human decision. A decision without a named person and a reason is refused. */
export function recordHumanDecision(record: DecisionRecord, decision: HumanDecision): DecisionRecord {
  if (!decision.decidedBy.trim()) throw new Error("A human decision needs a named decision-maker.");
  if (!decision.reason.trim()) throw new Error("A human decision needs a reason.");
  return {
    ...record,
    humanDecision: decision,
    overridden: EXPECTED[record.recommendation.recommendation] !== decision.decision,
  };
}

/** A decision counts as final only when a human recorded it. A recommendation alone is never final. */
export function isFinal(record: DecisionRecord): boolean {
  return record.humanDecision !== undefined;
}

export function openAppeal(record: DecisionRecord, appeal: Omit<Appeal, "resolution">): DecisionRecord {
  if (!appeal.grounds.trim()) throw new Error("An appeal needs stated grounds.");
  return { ...record, appeals: [...record.appeals, appeal] };
}
