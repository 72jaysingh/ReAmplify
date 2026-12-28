import { z } from "zod";
import { ARTIFACT_TYPES, StageConfigSchema, type ArtifactAssessment, type DecisionRecord, type EvaluatorRecommendation, type ImplementationFinding, type TechFinding } from "@reamplify/core";
import type { Dossier } from "@reamplify/agents";

export const CompetitionSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).default(""),
  createdAt: z.string(),
});
export type Competition = z.infer<typeof CompetitionSchema>;

export const RoundSchema = StageConfigSchema.extend({ competitionId: z.string() });
export type Round = z.infer<typeof RoundSchema>;

export const ArtifactInputSchema = z
  .object({
    type: z.enum(ARTIFACT_TYPES),
    name: z.string().max(200).optional(),
    text: z.string().max(200_000).optional(),
    url: z.string().max(2000).optional(),
  })
  .refine((a) => (a.text && a.text.trim()) || (a.url && a.url.trim()), { message: "An artifact needs text or a url." });

export const SubmissionInputSchema = z.object({
  team: z.string().min(1).max(200),
  artifacts: z.array(ArtifactInputSchema).min(1).max(20),
  /** Features the submission claims. Each is checked against the repository when one is supplied. */
  claims: z.array(z.string().min(3).max(300)).max(25).default([]),
});
export type SubmissionInput = z.infer<typeof SubmissionInputSchema>;

export interface Submission extends SubmissionInput {
  id: string;
  roundId: string;
  createdAt: string;
}

export interface RepoSummary {
  url: string;
  fileCount: number;
  testFileCount: number;
  languages: Record<string, number>;
  hasCi: boolean;
  hasReadme: boolean;
  /** Names at the top of the repository, files and folders, so a reader can see its shape. */
  topLevel: string[];
  truncated: boolean;
  placeholderSignals: { id: string; description: string; count: number; locations: { file: string; line: number; excerpt: string }[] }[];
}

export interface TechnologyReport extends TechFinding {
  limits: string[];
  evidenceDetails: { type: string; detail: string }[];
}

/** Whether the repository could be read, and if not, why. Never inferred: it is what happened when the download was tried. */
export interface RepoAccess {
  status: "read" | "not_supplied" | "not_found_or_private" | "unreachable" | "too_large" | "unsupported_url" | "failed";
  detail: string;
  method?: "github-archive" | "local-folder";
  skipped?: { tooLarge: number; unsafePath: number; ignoredFolder: number };
}
export interface Evaluation {
  id: string;
  submissionId: string;
  roundId: string;
  generatedAt: string;
  artifacts: ArtifactAssessment[];
  /** Artifacts present in the submission that the round neither requires nor permits. They were not read. */
  notAnalysed: { type: string; reason: string }[];
  dossier: Dossier | null;
  technology: TechnologyReport[];
  implementation: (ImplementationFinding & { claim?: string; filesExamined?: string[]; /** the check itself failed: a ReAmplify failure, not a finding about the code */ checkFailed?: boolean })[];
  repo: RepoSummary | null;
  repoAccess: RepoAccess;
  recommendation: EvaluatorRecommendation;
  decisionId: string;
  warnings: string[];
}

export type { DecisionRecord };
