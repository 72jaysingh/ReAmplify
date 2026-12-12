import { ProblemRecordSchema, sha256Hex, type EvidenceKind, type ProblemRecord } from "@reamplify/core";
import type { MappingProfile, RawRecord } from "./types.js";

/**
 * Mechanical normalisation: builds ProblemRecords from raw records using a mapping profile.
 * It does not interpret the text. Extracting the underlying problem from a long complaint is a model task (packages/agents).
 * IDs are deterministic, so importing the same file twice yields the same IDs.
 */
export async function normalizeRecords(
  raw: RawRecord[],
  profile: MappingProfile,
  kind: EvidenceKind = "documented_observation",
  createdAt: string = new Date().toISOString(),
): Promise<ProblemRecord[]> {
  const out: ProblemRecord[] = [];
  for (const r of raw) {
    const statement = profile.statementFields
      .map((f) => (r.fields[f] ?? "").trim())
      .filter(Boolean)
      .join("\n\n");
    if (!statement) continue;
    const title = profile.titleField ? (r.fields[profile.titleField] ?? "").trim() : "";
    const tags = (profile.tagFields ?? [])
      .flatMap((f) => (r.fields[f] ?? "").split(/[;,]/))
      .map((t) => t.trim())
      .filter(Boolean);
    const id = `prob_${(await sha256Hex(`${r.sourceId}|${r.rowIndex}|${r.contentHash}`)).slice(0, 16)}`;
    out.push(
      ProblemRecordSchema.parse({
        id,
        ...(title ? { title } : {}),
        statement,
        kind,
        provenance: [
          {
            sourceId: r.sourceId,
            sourceName: r.sourceName,
            ...(r.sourceUrl ? { sourceUrl: r.sourceUrl } : {}),
            accessMethod: r.accessMethod,
            retrievedAt: r.retrievedAt,
            contentHash: r.contentHash,
            licenseNote: r.licenseNote,
          },
        ],
        tags,
        createdAt,
      }),
    );
  }
  return out;
}

/** A problem the user types in themselves. It is a hypothesis until sources support it. */
export async function userIdeaRecord(text: string, now: Date = new Date()): Promise<ProblemRecord> {
  const statement = text.trim();
  if (!statement) throw new Error("Idea text is empty.");
  const hash = await sha256Hex(statement);
  return ProblemRecordSchema.parse({
    id: `prob_${hash.slice(0, 16)}`,
    statement,
    kind: "hypothesis",
    provenance: [
      {
        sourceId: "user-entered",
        sourceName: "User-entered idea",
        accessMethod: "user-entered",
        retrievedAt: now.toISOString(),
        contentHash: hash,
        licenseNote: "Provided by the user.",
      },
    ],
    tags: [],
    createdAt: now.toISOString(),
  });
}
