import { z } from "zod";
import { hashJson } from "./hash.js";

/** All criterion scores use a fixed 0 to 10 scale. A criterion's points are weight * score / 10. */
export const SCORE_MAX = 10;

export const CriterionSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "criterion id must be a lowercase slug"),
  name: z.string().min(1),
  weight: z.number().positive(),
  description: z.string().optional(),
  /**
   * When true, this criterion can only be scored if at least one cited documented observation is NOT self-reported.
   * Use it for facts about the world (problem authenticity, market need) that a submission cannot establish about itself.
   */
  requiresIndependentEvidence: z.boolean().optional(),
  /**
   * A score needs cited evidence from at least this many independent sources (different sites), or the criterion is Unknown.
   * It never lowers a score: too little corroboration means the criterion cannot be scored, not that it scored badly.
   */
  minIndependentSources: z.number().int().min(2).max(5).optional(),
  /** A score needs at least one cited item that demonstrates one of these, or the criterion is Unknown. */
  requiresShowing: z.array(z.enum(["problem_exists", "existing_solutions_fall_short", "solution_would_help"])).min(1).optional(),
});
export type Criterion = z.infer<typeof CriterionSchema>;

export const MandatoryRuleSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  criterionId: z.string().min(1),
  /** The rule triggers only when the criterion is scored (backed by evidence) below this value. Unknown never triggers it. */
  belowScore: z.number().min(0).max(SCORE_MAX),
  description: z.string().min(1),
});
export type MandatoryRule = z.infer<typeof MandatoryRuleSchema>;

export const RubricSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  name: z.string().min(1),
  /** Increases by one with every change. A published version is never edited. */
  version: z.number().int().positive(),
  totalWeight: z.number().positive(),
  criteria: z.array(CriterionSchema).min(1),
  thresholds: z.object({
    /** Points (out of totalWeight) the LOWER bound must reach to qualify. */
    qualify: z.number().min(0),
    /** Points below which even the UPPER bound means the problem is rejected. */
    reject: z.number().min(0),
    /** Share of total weight (0 to 1) that must be backed by evidence before a verdict of Qualified. */
    minCoverage: z.number().min(0).max(1),
  }),
  mandatoryRejectionRules: z.array(MandatoryRuleSchema).default([]),
  /** True only when the criteria come from the competition or sponsor itself. */
  officialCriteria: z.boolean().default(false),
  notes: z.string().optional(),
});
export type Rubric = z.infer<typeof RubricSchema>;

export interface RubricIssue {
  path: string;
  message: string;
}

/** Structural checks that a schema cannot express. Returns an empty list when the rubric is usable. */
export function validateRubric(rubric: Rubric): RubricIssue[] {
  const issues: RubricIssue[] = [];
  const ids = new Set<string>();
  for (const c of rubric.criteria) {
    if (ids.has(c.id)) issues.push({ path: `criteria.${c.id}`, message: "duplicate criterion id" });
    ids.add(c.id);
  }
  const sum = rubric.criteria.reduce((s, c) => s + c.weight, 0);
  if (Math.abs(sum - rubric.totalWeight) > 1e-9) {
    issues.push({ path: "criteria", message: `weights sum to ${sum}, expected totalWeight ${rubric.totalWeight}` });
  }
  const { qualify, reject } = rubric.thresholds;
  if (qualify > rubric.totalWeight) issues.push({ path: "thresholds.qualify", message: "exceeds totalWeight" });
  if (reject > qualify) issues.push({ path: "thresholds.reject", message: "must not exceed thresholds.qualify" });
  const ruleIds = new Set<string>();
  for (const r of rubric.mandatoryRejectionRules) {
    if (ruleIds.has(r.id)) issues.push({ path: `mandatoryRejectionRules.${r.id}`, message: "duplicate rule id" });
    ruleIds.add(r.id);
    if (!ids.has(r.criterionId)) {
      issues.push({ path: `mandatoryRejectionRules.${r.id}`, message: `unknown criterion '${r.criterionId}'` });
    }
  }
  return issues;
}

/** A rubric that parses but breaks a structural rule (weights, thresholds, rule targets). */
export class InvalidRubricError extends Error {}

export function parseRubric(input: unknown): Rubric {
  const rubric = RubricSchema.parse(input);
  const issues = validateRubric(rubric);
  if (issues.length > 0) {
    throw new InvalidRubricError(`Invalid rubric: ${issues.map((i) => `${i.path}: ${i.message}`).join("; ")}`);
  }
  return rubric;
}

/** Stable identity of an exact rubric version. Stored with every result so a score can be traced to the rules that made it. */
export async function rubricHash(rubric: Rubric): Promise<string> {
  return hashJson(rubric);
}

/** Returns a new rubric with the next version number. The input is never modified. */
export function nextRubricVersion(rubric: Rubric, changes: Partial<Omit<Rubric, "id" | "version">>): Rubric {
  return parseRubric({ ...rubric, ...changes, id: rubric.id, version: rubric.version + 1 });
}

/**
 * The rubric from the project proposal. The seven criteria and weights come from `docs/PROJECT_CONTEXT.json`.
 * The thresholds are NOT in the proposal. They are illustrative engineering placeholders that the team must confirm.
 */
export const ZECODE_PROBLEM_DISCOVERY_RUBRIC: Rubric = parseRubric({
  id: "zecode-problem-discovery",
  name: "ZeCode Labs Problem Discovery Rubric",
  version: 2,
  totalWeight: 100,
  criteria: [
    { id: "problem-severity", name: "Problem severity", weight: 20 },
    { id: "software-solvability", name: "Software solvability", weight: 25 },
    { id: "unmet-market-need", name: "Unmet market need", weight: 20, description: "Existing solutions leave the need unmet. A problem being common does not show this.", requiresShowing: ["existing_solutions_fall_short"], minIndependentSources: 2 },
    { id: "problem-frequency", name: "Problem frequency", weight: 10 },
    { id: "measurable-impact", name: "Measurable impact", weight: 10 },
    { id: "external-independence", name: "External independence", weight: 10 },
    { id: "global-applicability", name: "Global applicability", weight: 5 },
  ],
  thresholds: { qualify: 70, reject: 40, minCoverage: 0.7 },
  mandatoryRejectionRules: [],
  officialCriteria: false,
  notes:
    "Version 2: unmet market need now needs evidence that existing solutions fall short, from at least two independent sources, or it is Unknown. Version 1 let prevalence of a problem stand in for it. Criteria and weights are from the project proposal. Thresholds (qualify 70, reject 40, minCoverage 0.7) are illustrative placeholders, not from the proposal. The team must confirm them.",
});
