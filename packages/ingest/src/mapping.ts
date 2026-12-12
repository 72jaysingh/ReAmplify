import type { MappingProfile, SourceFormat } from "./types.js";
import type { Row } from "./formats.js";

const TITLE_NAMES = ["title", "name", "headline", "subject", "problem title", "problem name"];
const STATEMENT_NAMES = [
  "problem statement",
  "problem",
  "pain point",
  "pain",
  "complaint",
  "description",
  "details",
  "review",
  "content",
  "body",
  "summary",
  "idea",
  "text",
];
const URL_NAMES = ["url", "link", "source url", "permalink", "source"];

const norm = (s: string) => s.toLowerCase().replace(/[_\-]+/g, " ").trim();

export interface MappingSuggestion {
  profile: MappingProfile | null;
  /** True when no statement field could be chosen with confidence. A person must pick. */
  needsMapping: boolean;
  fields: string[];
  note: string;
}

/**
 * Proposes a mapping from column names. This is a convenience for first contact with a file.
 * It is not a substitute for a profile written from a real sample, and it is never silent:
 * the report says which fields were chosen.
 */
export function suggestMapping(rows: Row[], format: SourceFormat, sourceName: string): MappingSuggestion {
  const fields = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const pick = (names: string[]) => {
    for (const n of names) {
      const hit = fields.find((f) => norm(f) === n);
      if (hit) return hit;
    }
    return undefined;
  };
  const title = pick(TITLE_NAMES);
  const url = pick(URL_NAMES);
  const statement = pick(STATEMENT_NAMES);

  if (!statement && !title) {
    return {
      profile: null,
      needsMapping: true,
      fields,
      note: "No column looks like a problem statement. Choose which fields hold the problem text.",
    };
  }
  const statementFields = statement ? [statement] : title ? [title] : [];
  const profile: MappingProfile = {
    id: `auto-${format}`,
    sourceName,
    format,
    ...(title && title !== statement ? { titleField: title } : {}),
    statementFields,
    ...(url ? { urlField: url } : {}),
  };
  return {
    profile,
    needsMapping: false,
    fields,
    note: `Guessed from column names: statement='${statementFields.join("+")}'${title ? `, title='${title}'` : ""}${url ? `, url='${url}'` : ""}. Confirm before relying on it.`,
  };
}
