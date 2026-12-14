import type { Competition, Round, Submission, SubmissionInput } from "./types.js";
import { parseRubric } from "@reamplify/core";
/**
 * A sample competition for trying Evaluator mode in one step. Everything here is written by the ReAmplify team to exercise the real pipeline.
 * The repository belongs to a third party and is used only as public test material: the sample team does not claim to have written it.
 * One claim is deliberately false, so a visitor can see that a claim the code does not support is reported as unverified.
 */
export const SAMPLE_REPOSITORY = "https://github.com/sindresorhus/is-plain-obj";
export const SAMPLE_CLAIMS = [
  "Exports a function named isPlainObject as the default export.",
  "Ships TypeScript type definitions.",
  "Includes an automated test file.",
  "Validates values against a JSON Schema.",
];
export const SAMPLE_PROBLEM = "Developers repeatedly write their own checks for whether a value is a plain object, and the common shortcuts misclassify arrays, class instances and objects without a prototype, which causes subtle bugs when merging configuration or sanitising input.";
export const SAMPLE_SOLUTION = "A tiny dependency-free function that returns true only for objects created by an object literal, new Object() or Object.create(null), and false for arrays, class instances, null and built-in types. It ships type definitions and tests so it can be dropped into any JavaScript or TypeScript project.";
export const SAMPLE_COMPETITION_NAME = "Sample competition: open-source utility showcase";
export const SAMPLE_ROUND_ID = "round_sample";
export const SAMPLE_COMPETITION_ID = "comp_sample";
export const SAMPLE_SUBMISSION_ID = "sub_sample";
export function sampleRubric() {
  return parseRubric({
    id: "sample-utility-rubric", name: "Sample utility showcase rubric", version: 1, totalWeight: 100,
    criteria: [
      { id: "problem-authenticity", name: "Problem authenticity", weight: 35, requiresIndependentEvidence: true, description: "The problem is real, shown by evidence from outside the submission." },
      { id: "solution-clarity", name: "Solution clarity", weight: 30, description: "The submission says plainly what it does and for whom." },
      { id: "technical-feasibility", name: "Technical feasibility", weight: 35, description: "The approach is realistic for the size of the project." },
    ],
    thresholds: { qualify: 60, reject: 25, minCoverage: 0.5 },
    mandatoryRejectionRules: [], officialCriteria: false,
    notes: "Written by the ReAmplify team for the sample competition. Not an official rubric.",
  });
}
export function sampleCompetition(now: Date): Competition {
  return { id: SAMPLE_COMPETITION_ID, name: SAMPLE_COMPETITION_NAME, description: "A preconfigured competition for trying Evaluator mode. All text is written by the ReAmplify team.", createdAt: now.toISOString() };
}
export function sampleRound(): Round {
  return {
    id: SAMPLE_ROUND_ID, competitionId: SAMPLE_COMPETITION_ID, roundName: "Prototype round (sample)", stage: "prototype-submission",
    requiredArtifacts: ["problem_statement", "proposed_solution", "github_repository"], permittedArtifacts: ["technical_documentation", "pitch_deck"],
    videoSubstitutesDeployment: false, mandatoryTechnologies: [], evidenceStandard: "Claims about code are checked against the repository's files. Claims about the world need evidence from outside the submission.",
    rubric: sampleRubric(),
  };
}
export interface SampleOverrides { repository?: string; claims?: string[]; problem?: string; solution?: string; team?: string }
export function sampleSubmissionInput(o: SampleOverrides = {}): SubmissionInput {
  return {
    team: o.team ?? "Sample team (written by ReAmplify)",
    artifacts: [
      { type: "problem_statement", name: "Problem statement", text: o.problem ?? SAMPLE_PROBLEM },
      { type: "proposed_solution", name: "Proposed solution", text: o.solution ?? SAMPLE_SOLUTION },
      { type: "github_repository", name: "Repository", url: o.repository ?? SAMPLE_REPOSITORY },
    ],
    claims: o.claims ?? SAMPLE_CLAIMS,
  };
}
export function sampleSubmission(now: Date, o: SampleOverrides = {}): Submission {
  return { ...sampleSubmissionInput(o), id: SAMPLE_SUBMISSION_ID, roundId: SAMPLE_ROUND_ID, createdAt: now.toISOString() };
}