import { hashJson, sha256Hex } from "@reamplify/core";
import { parseByFormat } from "./formats.js";
import { detectInstructionLikeContent } from "./flags.js";
import { suggestMapping } from "./mapping.js";
import type { ImportOptions, ImportReport, MappingProfile, RawRecord, SkippedRow } from "./types.js";

export interface ImportResult {
  records: RawRecord[];
  report: ImportReport;
}

/**
 * Turns one file into raw records with provenance. Nothing is dropped silently:
 * every skipped row is listed with its reason, and an unclear mapping stops the import so a person can choose.
 */
export async function importFile(options: ImportOptions): Promise<ImportResult> {
  const { fileName, content, sourceName, format } = options;
  const fileHash = await sha256Hex(content);
  const parsed = parseByFormat(format, content, options.profile?.jsonPath);
  const warnings = [...parsed.warnings];
  const availableFields = Array.from(new Set(parsed.rows.flatMap((r) => Object.keys(r))));

  let profile: MappingProfile | null = options.profile ?? null;
  if (!profile) {
    const s = suggestMapping(parsed.rows, format, sourceName);
    profile = s.profile;
    warnings.push(s.note);
    if (s.needsMapping || !profile) {
      return {
        records: [],
        report: {
          fileName, fileHash, format, totalRows: parsed.rows.length, imported: 0, skipped: [],
          warnings, needsMapping: true, availableFields, usedProfile: null,
        },
      };
    }
  } else {
    const missing = profile.statementFields.filter((f) => !availableFields.includes(f));
    if (missing.length > 0 && parsed.rows.length > 0) {
      warnings.push(`Profile fields not found in this file: ${missing.join(", ")}.`);
    }
  }

  const now = (options.now ?? new Date()).toISOString();
  const records: RawRecord[] = [];
  const skipped: SkippedRow[] = [];
  const sourceId = `file:${fileName}:${fileHash.slice(0, 12)}`;

  for (let i = 0; i < parsed.rows.length; i++) {
    const row = parsed.rows[i] as Record<string, string>;
    const statement = profile.statementFields
      .map((f) => (row[f] ?? "").trim())
      .filter(Boolean)
      .join("\n\n");
    if (!statement) {
      skipped.push({ rowIndex: i, reason: `Empty statement (fields: ${profile.statementFields.join(", ")}).` });
      continue;
    }
    const flags = detectInstructionLikeContent(Object.values(row).join("\n"));
    records.push({
      sourceId,
      sourceName,
      ...(profile.urlField && row[profile.urlField] ? { sourceUrl: row[profile.urlField] as string } : {}),
      accessMethod: options.accessMethod ?? "user-import",
      retrievedAt: now,
      contentHash: await hashJson(row),
      fileHash,
      rowIndex: i,
      fields: row,
      licenseNote: options.licenseNote ?? "unknown",
      flags,
    });
  }

  if (records.some((r) => r.flags.length > 0)) {
    warnings.push(
      `${records.filter((r) => r.flags.length > 0).length} record(s) contain text that reads like instructions to an AI. They are kept as data and flagged.`,
    );
  }

  return {
    records,
    report: {
      fileName, fileHash, format, totalRows: parsed.rows.length, imported: records.length, skipped,
      warnings, needsMapping: false, availableFields, usedProfile: profile,
    },
  };
}
