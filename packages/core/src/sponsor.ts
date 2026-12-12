import type { FindingStatus } from "./stage.js";

export const TECH_LEVELS = [
  { level: 0, name: "Absent" },
  { level: 1, name: "Declared" },
  { level: 2, name: "Integrated" },
  { level: 3, name: "Operationally demonstrated" },
  { level: 4, name: "Material contribution" },
] as const;
export type TechLevel = 0 | 1 | 2 | 3 | 4;

/**
 * Kinds of evidence about a sponsor technology, weakest to strongest.
 * - participant_declaration: the participant says they use it.
 * - dependency_presence: a package or config entry exists. Does not show it is used.
 * - code_integration: non-test, non-mock code imports and calls it.
 * - authorized_runtime_record: hosting, deployment or invocation records the organiser may rely on.
 * - observed_operation: an evaluator-controlled run shows the technology doing work.
 * - material_contribution_assessment: a reviewed judgement that the solution depends on it. Only counts on top of level 3 evidence.
 * - verified_absence: a sponsor-defined check established the technology is not used.
 * - service_outage: the check itself failed (timeout, 5xx). Says nothing about the participant.
 */
export const TECH_EVIDENCE_TYPES = [
  "participant_declaration",
  "dependency_presence",
  "code_integration",
  "authorized_runtime_record",
  "observed_operation",
  "material_contribution_assessment",
  "verified_absence",
  "service_outage",
] as const;
export type TechEvidenceType = (typeof TECH_EVIDENCE_TYPES)[number];

export interface TechEvidence {
  type: TechEvidenceType;
  detail: string;
  /** Where the evidence came from, for the audit trail. */
  source?: string;
}

export interface TechLevelResult {
  level: TechLevel;
  levelName: string;
  basis: string[];
  /** True when an outage prevented a check. The check should be retried before any conclusion. */
  retryRequired: boolean;
  warnings: string[];
}

export function techLevelName(level: TechLevel): string {
  return TECH_LEVELS[level].name;
}

/**
 * Computes the highest level the evidence supports. Declaration and dependency presence never exceed level 1:
 * "declared is not used" and "installed is not operating".
 */
export function computeTechLevel(evidence: TechEvidence[]): TechLevelResult {
  const has = (t: TechEvidenceType) => evidence.filter((e) => e.type === t);
  const warnings: string[] = [];
  const basis: string[] = [];
  let level: TechLevel = 0;

  if (has("participant_declaration").length > 0) {
    level = 1;
    basis.push("Participant declared usage.");
  }
  if (has("dependency_presence").length > 0) {
    if (level < 1) level = 1;
    basis.push("A dependency or configuration entry exists. This does not show the technology is used.");
  }
  if (has("code_integration").length > 0) {
    level = 2;
    basis.push("Non-test code integrates the technology.");
  }
  const operational = [...has("authorized_runtime_record"), ...has("observed_operation")];
  if (operational.length > 0) {
    level = 3;
    basis.push("Operational use is shown by runtime records or an observed run.");
  }
  const material = has("material_contribution_assessment");
  if (material.length > 0) {
    if (level >= 3) {
      level = 4;
      basis.push("Reviewed assessment finds the technology materially contributes.");
    } else {
      warnings.push("A material-contribution assessment was ignored: it needs level 3 operational evidence first.");
    }
  }
  if (has("verified_absence").length > 0 && level > 0) {
    warnings.push("Evidence of use and verified absence conflict. Needs human review.");
  }

  return {
    level,
    levelName: techLevelName(level),
    basis,
    retryRequired: has("service_outage").length > 0,
    warnings,
  };
}

export interface TechRequirement {
  technology: string;
  minimumLevel: TechLevel;
  effect: "eligibility" | "scoring" | "both";
}

export interface TechFinding {
  technology: string;
  requiredLevel: TechLevel;
  achieved: TechLevelResult;
  status: FindingStatus;
  requiresHumanReview: boolean;
  explanation: string;
}

/**
 * Compares evidence with a requirement. `confirmed_noncompliant` needs positive evidence of absence.
 * An outage or a missing check yields `unverified`, never a penalty.
 */
export function checkTechCompliance(
  requirement: TechRequirement,
  evidence: TechEvidence[],
  options: { retriesExhausted?: boolean } = {},
): TechFinding {
  const achieved = computeTechLevel(evidence);
  const base = { technology: requirement.technology, requiredLevel: requirement.minimumLevel, achieved };

  if (requirement.minimumLevel === 0) {
    return { ...base, status: "not_applicable", requiresHumanReview: false, explanation: "No minimum level is required." };
  }
  if (achieved.level >= requirement.minimumLevel) {
    return {
      ...base,
      status: "verified",
      requiresHumanReview: achieved.warnings.length > 0,
      explanation: `Level ${achieved.level} (${achieved.levelName}) meets the required level ${requirement.minimumLevel}.`,
    };
  }
  const absent = evidence.some((e) => e.type === "verified_absence");
  if (absent && achieved.level === 0) {
    return {
      ...base,
      status: "confirmed_noncompliant",
      requiresHumanReview: true,
      explanation: "A sponsor-defined check established that the technology is not used. A human must confirm before any consequence.",
    };
  }
  if (achieved.retryRequired && !options.retriesExhausted) {
    return {
      ...base,
      status: "unverified",
      requiresHumanReview: false,
      explanation: "A verification attempt failed because of a service outage. Retry before drawing any conclusion.",
    };
  }
  return {
    ...base,
    status: achieved.level > 0 ? "partially_verified" : "unverified",
    requiresHumanReview: true,
    explanation:
      achieved.level > 0
        ? `Evidence supports level ${achieved.level} (${achieved.levelName}), below the required ${requirement.minimumLevel}. Not proof of non-use.`
        : "No evidence either way was found. Absence of evidence is not evidence of absence.",
  };
}
