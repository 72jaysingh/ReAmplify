import { z } from "zod";
import { SCORE_MAX } from "./rubric.js";

/** A criterion backed by at least one evidence item. The score is the assessor's judgement of that evidence. */
export const ScoredAssessmentSchema = z
  .object({
    status: z.literal("scored"),
    criterionId: z.string().min(1),
    score: z.number().min(0).max(SCORE_MAX),
    evidenceIds: z.array(z.string().min(1)).min(1),
    rationale: z.string().min(1),
  })
  .strict();

/**
 * A criterion without sufficient evidence. It has no score field and the schema is strict,
 * so an invented score on an unknown criterion fails validation.
 */
export const UnknownAssessmentSchema = z
  .object({
    status: z.literal("unknown"),
    criterionId: z.string().min(1),
    reason: z.string().min(1),
    /** What evidence would let this criterion be scored. */
    neededEvidence: z.string().optional(),
    evidenceIds: z.array(z.string().min(1)).default([]),
  })
  .strict();

export const CriterionAssessmentSchema = z.discriminatedUnion("status", [
  ScoredAssessmentSchema,
  UnknownAssessmentSchema,
]);
export type CriterionAssessment = z.infer<typeof CriterionAssessmentSchema>;
export type ScoredAssessment = z.infer<typeof ScoredAssessmentSchema>;
export type UnknownAssessment = z.infer<typeof UnknownAssessmentSchema>;
