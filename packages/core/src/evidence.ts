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

/** What a quoted passage demonstrates. A problem being common is not the same as existing solutions falling short. */
export const EVIDENCE_SHOWS = ["problem_exists", "existing_solutions_fall_short", "solution_would_help", "other"] as const;
export type EvidenceShows = (typeof EVIDENCE_SHOWS)[number];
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
    /** What the quote demonstrates, as judged by the agent that cited it. Absent on older records. */
    shows: z.enum(EVIDENCE_SHOWS).optional(),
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

const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu", "ltd", "plc"]);
/** The registrable part of a host: www.blog.example.com gives example.com, shop.example.co.uk gives example.co.uk. */
export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().replace(/^www\./, "").split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");
  const n = SECOND_LEVEL.has(labels[labels.length - 2] as string) && (labels[labels.length - 1] as string).length === 2 ? 3 : 2;
  return labels.slice(-n).join(".");
}
/**
 * Two pieces of evidence are not independent when they come from the same site, however many agents quoted it.
 * Items with no web address are grouped by their source id, so two quotes from one imported file count once.
 */
export function independenceGroup(e: Evidence): string {
  const p = e.provenance[0];
  if (!p) return "none";
  if (p.sourceUrl) {
    try {
      return registrableDomain(new URL(p.sourceUrl).host);
    } catch {
      /* fall through */
    }
  }
  return p.sourceId;
}
export type SourceCategory = "institutional" | "research" | "community" | "other-web" | "not-a-web-source";
/**
 * A plain label for the kind of site, so a reader can weigh it. It is not a credibility score and it is not used to change any score:
 * whether a site is trustworthy for a given claim is a judgement this code does not make.
 */
export function sourceCategory(e: Evidence): SourceCategory {
  const url = e.provenance[0]?.sourceUrl;
  if (!url) return "not-a-web-source";
  let host = "";
  try { host = new URL(url).host.toLowerCase(); } catch { return "other-web"; }
  if (/(^|\.)(gov|edu|int|mil)$/.test(host) || /\.(gov|edu|ac)\.[a-z]{2}$/.test(host) || /(^|\.)(europa\.eu|who\.int|worldbank\.org|oecd\.org)$/.test(host)) return "institutional";
  if (/(^|\.)(arxiv\.org|doi\.org|pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov|openalex\.org|semanticscholar\.org|nature\.com|sciencedirect\.com|springer\.com|jstor\.org)$/.test(host)) return "research";
  if (/(^|\.)(news\.ycombinator\.com|stackexchange\.com|stackoverflow\.com|github\.com|reddit\.com|quora\.com)$/.test(host)) return "community";
  return "other-web";
}
