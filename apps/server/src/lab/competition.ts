import { parseRubric, type Rubric } from "@reamplify/core";
import type { Round } from "../types.js";
import type { RowDef } from "./rows.js";

/**
 * The Amplify Your Ideas competition, configured from its official hackathon page
 * (https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas, read 2026-12-25).
 *
 * OFFICIAL: the four scoring criteria, their 25% weights and what judges look for; the submission requirements; that apps which are
 * not live do not move on to judging (the ship gate); the five category tags.
 * REAMPLIFY ASSUMPTIONS (labelled wherever they are shown): the score thresholds, which the page does not publish; the reading that a
 * requirement can be checked from public material; the 0 to 10 scale per criterion. ReAmplify does not know how AWS combines its AI and
 * human scoring at Gate 1 and does not predict it.
 */
export const LAB_COMPETITION = {
  id: "amplify-your-ideas",
  name: "Amplify Your Ideas (AWS Builder Center hackathon)",
  source: "https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas",
  rulesReadAt: "2026-12-25",
  officialNote:
    "Scoring criteria, weights and requirements are taken from the official hackathon page. Score thresholds are ReAmplify assumptions: the page publishes none. This is an independent ReAmplify evaluation, not an AWS ranking and not a prediction of results.",
} as const;

/** Bump when the Lab's pipeline changes in a way that changes results, so cached evaluations are redone. */
export const LAB_ENGINE_VERSION = "lab-4";
/**
 * The four official criteria as AWS publishes them, 25% each. Kept for the overview and the docs only: the Lab no longer scores against
 * them (owner's decision 2026-12-27: scored on AWS's criteria, entries come out nearly the same). See labRows().
 */
export const OFFICIAL_CRITERIA = [
  { id: "technical-innovation", name: "Technical innovation and originality", weight: 25, description: "Official: how fresh the idea is and how creatively it uses Amplify and other AWS services, such as a new approach to a familiar problem, an unexpected mix of services, or a feature judges have not seen before." },
  { id: "craft-execution", name: "Craft and execution", weight: 25, description: "Official: how well the app is built and how reliably it runs at its public URL: a clean, responsive UI, solid error handling, a well-organized repository, and a README that lets someone else run the code." },
  { id: "usefulness-impact", name: "Usefulness and impact", weight: 25, description: "Official: how well the app solves a real problem for real people in its category. The strongest entries name a specific user, show the problem clearly, and prove the app makes their day faster, easier or better." },
  { id: "creativity-storytelling", name: "Creativity and storytelling", weight: 25, description: "Official: how clearly and compellingly the article and demo video explain the idea, the build and what was learned. A strong entry opens with the problem, shows the app working in the video, and shares an honest 'aha' moment." },
] as const;
/**
 * The five rows a model judges from the submission's text and repository. ReAmplify's rows, not AWS's. None needs independent evidence
 * from the judge: the independent-confirmation row (search.ts) carries that.
 */
export function labRubric(): Rubric {
  return parseRubric({
    id: "amplify-lab-rows",
    name: "ReAmplify Lab rows",
    version: 1,
    totalWeight: 65,
    criteria: [
      { id: "problem-severity", name: "Problem severity and reach", weight: 15, description: "How serious and widespread the problem is, by the entry's own account: who is affected, how badly, how often. A serious problem for a small group scores as high as one for a large group. Judge the problem, not the solution." },
      { id: "solution-fit", name: "Solution fit", weight: 10, description: "How well what was built answers that problem for those people: whether the features address the stated pain, and whether the entry shows the build working for its user." },
      { id: "code-aws", name: "Code quality and AWS use", weight: 15, description: "Quality of the repository (structure, tests, README that lets someone run it, error handling) and real use of AWS services in the code, from the repository files and ReAmplify's observations. A dependency that is listed but never used is not use." },
      { id: "technical-depth", name: "Technical depth and originality", weight: 10, description: "How deep and original the engineering is, from the repository, the write-up and how the entry differs from existing solutions: a new approach, an unexpected mix of services, a hard part solved." },
      { id: "presentation", name: "Presentation of the build", weight: 15, description: "How clearly the write-up explains the problem, the build and what was learned: it opens with the problem, shows the app, and shares an honest lesson. Judged from the write-up only; the video is not analysed." },
    ],
    // Required by the schema, unused: labScores drops the verdict, and the Lab's decision layer (rows.ts) does not use thresholds.
    thresholds: { qualify: 45, reject: 20, minCoverage: 0.7 },
    mandatoryRejectionRules: [],
    officialCriteria: false,
    notes:
      "These rows are ReAmplify's, not AWS's. Weights are relative points that need not add up to 100. The thresholds in this rubric are required by the schema and are not used: the Lab produces no verdict.",
  });
}
export type LabRowSource = "judge" | "site" | "search" | "paused";
/** All eight rows of the Lab decision, with their relative weights (owner's decision 2026-12-27). */
export function labRows(): (RowDef & { source: LabRowSource })[] {
  return [
    { id: "problem-severity", label: "Problem severity and reach", weight: 15, source: "judge" },
    { id: "independent-confirmation", label: "Independent confirmation of the problem", weight: 10, source: "search" },
    { id: "solution-fit", label: "Solution fit", weight: 10, source: "judge" },
    { id: "working-deployment", label: "Working deployment", weight: 15, source: "site" },
    { id: "code-aws", label: "Code quality and AWS use", weight: 15, source: "judge" },
    { id: "technical-depth", label: "Technical depth and originality", weight: 10, source: "judge" },
    { id: "presentation", label: "Presentation of the build", weight: 15, source: "judge" },
    { id: "demo-video", label: "Demo video", weight: 10, source: "paused", paused: true },
  ];
}
export function labRound(): Round {
  return {
    id: "round_ayi_gate1",
    competitionId: LAB_COMPETITION.id,
    roundName: "Gate 1 (independent ReAmplify reading)",
    stage: "prototype-submission",
    requiredArtifacts: ["proposed_solution", "github_repository", "deployed_application_url", "demo_video"],
    permittedArtifacts: ["technical_documentation"],
    videoSubstitutesDeployment: false,
    mandatoryTechnologies: [{ technology: "AWS Amplify", minimumLevel: 2, effect: "eligibility" }],
    evidenceStandard:
      "The project write-up is the team's own claim. Code claims are checked against the repository's files, read and never run. Links are checked for reachability only. Video content is not analysed.",
    rubric: labRubric(),
  };
}

/** The official submission requirements, each checked from public material where that is possible. */
export const LAB_REQUIREMENTS = [
  { id: "agent-toolkit", label: "Agent Toolkit: proof the Amplify skill was installed and used", official: true },
  { id: "amplify-deployment", label: "A web app deployed on AWS Amplify", official: true },
  { id: "live-app", label: "Live app reachable at a public URL (ship gate)", official: true },
  { id: "github-repo", label: "GitHub repository with the app code and a README", official: true },
  { id: "demo-video", label: "Demo video under 3 minutes on an allowed host", official: true },
  { id: "article", label: "Article of 500+ words covering the required topics", official: true },
  { id: "category-tag", label: "One category tag", official: true },
  { id: "open-source-licence", label: "An open-source licence in the repository", official: false },
] as const;
export type LabRequirementId = (typeof LAB_REQUIREMENTS)[number]["id"];

