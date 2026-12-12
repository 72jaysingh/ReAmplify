import type { AccessMethod, EvidenceKind } from "@reamplify/core";

export const FORMATS = ["csv", "json", "markdown", "text", "html"] as const;
export type SourceFormat = (typeof FORMATS)[number];

/** One record as it came out of a file, before any interpretation. */
export interface RawRecord {
  /** `file:<name>:<first 12 chars of file hash>`: identifies the exact file version. */
  sourceId: string;
  sourceName: string;
  sourceUrl?: string;
  accessMethod: AccessMethod;
  retrievedAt: string;
  /** Hash of this record's own content. */
  contentHash: string;
  /** Hash of the whole file the record came from. */
  fileHash: string;
  rowIndex: number;
  fields: Record<string, string>;
  licenseNote: string;
  /** Signals worth showing a person, such as text that reads like an instruction to an AI. Not a security control. */
  flags: string[];
}

/**
 * Tells the importer which fields hold what. Written from a REAL sample of a source's export.
 * Never guess a source's schema: until a profile exists the importer proposes a mapping and asks a person to confirm it.
 */
export interface MappingProfile {
  id: string;
  sourceName: string;
  format: SourceFormat;
  /** For JSON: dot path to the array of records. Omit when the file is already an array. */
  jsonPath?: string;
  titleField?: string;
  /** Fields joined (in order) to form the problem statement. */
  statementFields: string[];
  urlField?: string;
  tagFields?: string[];
}

export interface ImportOptions {
  fileName: string;
  content: string;
  sourceName: string;
  /** Required. The importer never assumes a format from content alone. */
  format: SourceFormat;
  profile?: MappingProfile;
  accessMethod?: AccessMethod;
  /** Defaults to "unknown". Record what the source's terms allow. */
  licenseNote?: string;
  /** What the records are. Third-party problem statements and complaints are observations. The user's own ideas are hypotheses. */
  recordKind?: EvidenceKind;
  now?: Date;
}

export interface SkippedRow {
  rowIndex: number;
  reason: string;
}

export interface ImportReport {
  fileName: string;
  fileHash: string;
  format: SourceFormat;
  totalRows: number;
  imported: number;
  skipped: SkippedRow[];
  warnings: string[];
  /** Set when the importer could not decide the mapping. A person must choose fields. */
  needsMapping: boolean;
  availableFields: string[];
  usedProfile: MappingProfile | null;
}
