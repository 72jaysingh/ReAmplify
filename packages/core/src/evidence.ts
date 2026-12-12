import { z } from "zod";

export const ACCESS_METHODS = ["user-import", "official-api", "public-fetch", "user-entered"] as const;
export type AccessMethod = (typeof ACCESS_METHODS)[number];

export const ProvenanceSchema = z.object({
  sourceId: z.string().min(1),
  sourceName: z.string().min(1),
  sourceUrl: z.string().optional(),
  accessMethod: z.enum(ACCESS_METHODS),
  retrievedAt: z.string().min(1),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/, "contentHash must be a lowercase sha256 hex string"),
  /** Terms under which the data may be used. Defaults to "unknown": nobody has checked. */
  licenseNote: z.string().default("unknown"),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const EVIDENCE_KINDS = ["documented_observation", "hypothesis"] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

/** Where a statement came from. Only `source` can back a documented observation. */
export const EVIDENCE_ORIGINS = ["source", "simulation", "model_inference", "user_assertion"] as const;
export type EvidenceOrigin = (typeof EVIDENCE_ORIGINS)[number];

export const STANCES = ["supports", "contradicts", "neutral"] as const;
export type Stance = (typeof STANCES)[number];

export const EvidenceSchema = z
  .object({
    id: z.string().min(1),
    claim: z.string().min(1),
    /** Exact text from the source that backs the claim. Required for documented observations. */
    quote: z.string().optional(),
    kind: z.enum(EVIDENCE_KINDS),
    origin: z.enum(EVIDENCE_ORIGINS),
    stance: z.enum(STANCES),
    provenance: z.array(ProvenanceSchema),
    /** Artifact the evidence came from, when evaluating a submission. */
    artifactType: z.string().optional(),
    /** True when the evidence is a statement by the party being evaluated (a submission's own documents). Treated as false when absent. */
    selfReported: z.boolean().optional(),
  })
  .superRefine((e, ctx) => {
    if (e.kind === "documented_observation") {
      if (e.origin !== "source") {
        ctx.addIssue({ code: "custom", message: "documented_observation requires origin 'source'", path: ["origin"] });
      }
      if (e.provenance.length === 0) {
        ctx.addIssue({ code: "custom", message: "documented_observation requires provenance", path: ["provenance"] });
      }
      if (!e.quote || e.quote.trim().length === 0) {
        ctx.addIssue({ code: "custom", message: "documented_observation requires a quote", path: ["quote"] });
      }
    } else if (e.origin === "source") {
      // A hypothesis may not pretend to be sourced: keep the two categories disjoint.
      ctx.addIssue({ code: "custom", message: "origin 'source' must be a documented_observation", path: ["kind"] });
    }
  });
export type Evidence = z.infer<typeof EvidenceSchema>;

/** Only documented observations count as evidence. Simulated interviews and model inferences never do. */
export function countsAsEvidence(e: Pick<Evidence, "kind">): boolean {
  return e.kind === "documented_observation";
}

export const ProblemRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string().optional(),
  /** The underlying problem, stated in one self-contained passage. */
  statement: z.string().min(1),
  /** documented_observation: stated in a source. hypothesis: the user's own idea or assumption. */
  kind: z.enum(EVIDENCE_KINDS),
  provenance: z.array(ProvenanceSchema).min(1),
  duplicateGroupId: z.string().optional(),
  tags: z.array(z.string()).default([]),
  createdAt: z.string().min(1),
});
export type ProblemRecord = z.infer<typeof ProblemRecordSchema>;
