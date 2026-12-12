import { z } from "zod";
import type { Evidence } from "./evidence.js";
import { RubricSchema } from "./rubric.js";

export const ARTIFACT_TYPES = [
  "problem_statement",
  "proposed_solution",
  "application_form",
  "pitch_deck",
  "technical_documentation",
  "github_repository",
  "deployed_application_url",
  "demo_video",
  "sample_datasets",
  "authorized_cloud_evidence",
] as const;
export type ArtifactType = (typeof ARTIFACT_TYPES)[number];

export const STAGES = ["problem-only", "solution-proposal", "prototype-submission", "final-evaluation"] as const;
export type StageName = (typeof STAGES)[number];

export const FINDING_STATUSES = [
  "not_applicable",
  "verified",
  "partially_verified",
  "unverified",
  "confirmed_noncompliant",
] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export const StageConfigSchema = z.object({
  id: z.string().min(1),
  roundName: z.string().min(1),
  stage: z.enum(STAGES),
  /** Artifacts the organiser requires in this round. Only these can create an eligibility gap. */
  requiredArtifacts: z.array(z.enum(ARTIFACT_TYPES)),
  /** Artifacts the organiser allows but does not require. Required artifacts are implicitly permitted. */
  permittedArtifacts: z.array(z.enum(ARTIFACT_TYPES)).default([]),
  /** When true, a demo video satisfies a required deployed_application_url. */
  videoSubstitutesDeployment: z.boolean().default(false),
  mandatoryTechnologies: z
    .array(
      z.object({
        technology: z.string().min(1),
        minimumLevel: z.number().int().min(0).max(4),
        effect: z.enum(["eligibility", "scoring", "both"]),
      }),
    )
    .default([]),
  evidenceStandard: z.string().default(""),
  rubric: RubricSchema,
});
export type StageConfig = z.infer<typeof StageConfigSchema>;

/**
 * Defaults per stage, taken from the proposal's "do not assume" rules. They are conveniences only:
 * the organiser's configuration always wins, and the organiser must confirm every preset.
 */
export const STAGE_PRESETS: Record<StageName, { required: ArtifactType[]; permitted: ArtifactType[] }> = {
  "problem-only": {
    required: ["problem_statement"],
    permitted: ["application_form", "pitch_deck"],
  },
  "solution-proposal": {
    required: ["problem_statement", "proposed_solution"],
    permitted: ["application_form", "pitch_deck", "technical_documentation"],
  },
  "prototype-submission": {
    required: ["problem_statement", "proposed_solution", "github_repository"],
    permitted: [
      "application_form",
      "pitch_deck",
      "technical_documentation",
      "deployed_application_url",
      "demo_video",
      "sample_datasets",
      "authorized_cloud_evidence",
    ],
  },
  "final-evaluation": {
    required: ["problem_statement", "proposed_solution", "github_repository"],
    permitted: [
      "application_form",
      "pitch_deck",
      "technical_documentation",
      "deployed_application_url",
      "demo_video",
      "sample_datasets",
      "authorized_cloud_evidence",
    ],
  },
};

/**
 * What each stage evaluates, taken from the proposal. Names only: weights, thresholds and which criteria need
 * independent evidence are the organiser's decisions. `independent` marks facts about the world that a submission
 * cannot establish about itself. It is a suggestion the organiser can change.
 */
export const STAGE_CRITERIA_SUGGESTIONS: Record<StageName, { name: string; independent: boolean }[]> = {
  "problem-only": [
    { name: "Problem authenticity", independent: true },
    { name: "Problem severity", independent: false },
    { name: "Market need", independent: true },
    { name: "Competition fit", independent: false },
    { name: "Supporting evidence", independent: false },
  ],
  "solution-proposal": [
    { name: "Problem quality", independent: false },
    { name: "Proposed solution", independent: false },
    { name: "Technical feasibility", independent: false },
    { name: "Differentiation", independent: true },
    { name: "Requested architecture", independent: false },
  ],
  "prototype-submission": [
    { name: "Problem quality", independent: false },
    { name: "Proposed solution", independent: false },
    { name: "Submitted source code", independent: false },
    { name: "Live deployment where required", independent: false },
    { name: "Demo evidence", independent: false },
    { name: "Functional tests", independent: false },
    { name: "Required technology usage", independent: false },
  ],
  "final-evaluation": [
    { name: "End-to-end capabilities", independent: false },
    { name: "Implementation quality", independent: false },
    { name: "Specified performance requirements", independent: false },
    { name: "Specified security requirements", independent: false },
    { name: "Specified scalability evidence", independent: false },
  ],
};

export type Applicability = "required" | "permitted" | "not_applicable";
export type Presence = "present" | "absent";

export interface ArtifactAssessment {
  artifact: ArtifactType;
  applicability: Applicability;
  presence: Presence;
  /** What this artifact means for the evaluation. */
  outcome:
    | "required_present"
    | "required_satisfied_by_substitute"
    | "required_missing"
    | "permitted_present"
    | "permitted_absent"
    | "not_applicable_absent"
    | "ignored_not_permitted";
  /** Always false for anything except a missing required artifact. Never a score deduction. */
  eligibilityGap: boolean;
  /** Status of the artifact-presence check alone. Presence is not verification. */
  findingStatus: FindingStatus;
  note: string;
}

export interface SubmissionArtifacts {
  present: ArtifactType[];
}

/** Decides what each artifact means in this round. An artifact the round does not require can never count against a submission. */
export function assessArtifacts(config: StageConfig, submission: SubmissionArtifacts): ArtifactAssessment[] {
  const present = new Set(submission.present);
  const required = new Set(config.requiredArtifacts);
  const permitted = new Set([...config.permittedArtifacts, ...config.requiredArtifacts]);

  return ARTIFACT_TYPES.map((artifact): ArtifactAssessment => {
    const isPresent = present.has(artifact);
    const presence: Presence = isPresent ? "present" : "absent";

    if (required.has(artifact)) {
      if (isPresent) {
        return {
          artifact,
          applicability: "required",
          presence,
          outcome: "required_present",
          eligibilityGap: false,
          findingStatus: "unverified",
          note: "Required artifact is present. Its content has not been examined yet.",
        };
      }
      if (artifact === "deployed_application_url" && config.videoSubstitutesDeployment && present.has("demo_video")) {
        return {
          artifact,
          applicability: "required",
          presence,
          outcome: "required_satisfied_by_substitute",
          eligibilityGap: false,
          findingStatus: "partially_verified",
          note: "Organiser allows a demo video in place of a deployment. A recording is weaker evidence than a functional test.",
        };
      }
      return {
        artifact,
        applicability: "required",
        presence,
        outcome: "required_missing",
        eligibilityGap: true,
        findingStatus: "unverified",
        note: "Required artifact was not found. This is flagged for human review, not rejected: the artifact may be inaccessible or misfiled.",
      };
    }

    if (permitted.has(artifact)) {
      return {
        artifact,
        applicability: "permitted",
        presence,
        outcome: isPresent ? "permitted_present" : "permitted_absent",
        eligibilityGap: false,
        findingStatus: isPresent ? "unverified" : "not_applicable",
        note: isPresent ? "Permitted artifact is present." : "Not required in this round. No effect on the evaluation.",
      };
    }

    return {
      artifact,
      applicability: "not_applicable",
      presence,
      outcome: isPresent ? "ignored_not_permitted" : "not_applicable_absent",
      eligibilityGap: false,
      findingStatus: "not_applicable",
      note: isPresent
        ? "Artifact is not required or permitted in this round. It is not analysed and not scored."
        : "Not applicable in this round.",
    };
  });
}

/** Evidence from an artifact the round neither requires nor permits is dropped before scoring. */
export function filterEvidenceForStage(config: StageConfig, evidence: Evidence[]): { used: Evidence[]; excluded: Evidence[] } {
  const allowed = new Set<string>([...config.requiredArtifacts, ...config.permittedArtifacts]);
  const used: Evidence[] = [];
  const excluded: Evidence[] = [];
  for (const e of evidence) {
    if (e.artifactType !== undefined && !allowed.has(e.artifactType)) excluded.push(e);
    else used.push(e);
  }
  return { used, excluded };
}
