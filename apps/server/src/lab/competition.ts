import { parseRubric, type Rubric } from "@reamplify/core";
import type { Round } from "../types.js";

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
export const LAB_ENGINE_VERSION = "lab-3";

export function labRubric(): Rubric {
  return parseRubric({
    id: "amplify-your-ideas-official",
    name: "Amplify Your Ideas scoring criteria",
    version: 1,
    totalWeight: 100,
    criteria: [
      {
        id: "technical-innovation",
        name: "Technical innovation and originality",
        weight: 25,
        description:
          "Official: how fresh the idea is and how creatively it uses Amplify and other AWS services, such as a new approach to a familiar problem, an unexpected mix of services, or a feature judges have not seen before.",
      },
      {
        id: "craft-execution",
        name: "Craft and execution",
        weight: 25,
        description:
          "Official: how well the app is built and how reliably it runs at its public URL: a clean, responsive UI, solid error handling, a well-organized repository, and a README that lets someone else run the code.",
      },
      {
        id: "usefulness-impact",
        name: "Usefulness and impact",
        weight: 25,
        requiresIndependentEvidence: true,
        description:
          "Official: how well the app solves a real problem for real people in its category. The strongest entries name a specific user, show the problem clearly, and prove the app makes their day faster, easier or better.",
      },
      {
        id: "creativity-storytelling",
        name: "Creativity and storytelling",
        weight: 25,
        description:
          "Official: how clearly and compellingly the article and demo video explain the idea, the build and what was learned. A strong entry opens with the problem, shows the app working in the video, and shares an honest 'aha' moment.",
      },
    ],
    // ReAmplify assumptions. The official page publishes no thresholds.
    thresholds: { qualify: 70, reject: 30, minCoverage: 0.75 },
    mandatoryRejectionRules: [],
    officialCriteria: true,
    notes:
      "Criteria, weights and descriptions are official (hackathon page, read 2026-12-25). Thresholds (70 to qualify, 30 to reject, 75% coverage) are ReAmplify assumptions and are not published by AWS.",
  });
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
