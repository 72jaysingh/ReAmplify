import { sha256Hex, type ProblemRecord, type Provenance } from "@reamplify/core";
import type { RawRecord } from "@reamplify/ingest";

/** A text the agents may cite. Its provenance is carried into every piece of evidence taken from it. */
export interface SourceDocument {
  id: string;
  name: string;
  url?: string;
  text: string;
  provenance: Provenance;
  /** True for a submission's own documents. Evidence taken from them is marked self-reported. */
  selfReported?: boolean;
  /** The kind of submission artifact this text came from, when it came from one. */
  artifactType?: string;
}

export function sourceFromProblem(record: ProblemRecord): SourceDocument {
  const p = record.provenance[0] as Provenance;
  return {
    id: record.id,
    name: record.title ? `${p.sourceName}: ${record.title}` : p.sourceName,
    ...(p.sourceUrl ? { url: p.sourceUrl } : {}),
    text: record.title ? `${record.title}\n\n${record.statement}` : record.statement,
    provenance: p,
  };
}

export async function sourceFromRaw(raw: RawRecord): Promise<SourceDocument> {
  const text = [raw.fields.title, raw.fields.text].filter(Boolean).join("\n\n");
  return {
    id: `src_${(await sha256Hex(`${raw.sourceId}|${raw.contentHash}`)).slice(0, 16)}`,
    name: raw.sourceName,
    ...(raw.sourceUrl ? { url: raw.sourceUrl } : {}),
    text,
    provenance: {
      sourceId: raw.sourceId,
      sourceName: raw.sourceName,
      ...(raw.sourceUrl ? { sourceUrl: raw.sourceUrl } : {}),
      accessMethod: raw.accessMethod,
      retrievedAt: raw.retrievedAt,
      contentHash: raw.contentHash,
      licenseNote: raw.licenseNote,
    },
  };
}

/** Web search is a port with no built-in provider. Until a provider is configured, research uses imported records and supplied URLs only. */
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebSearchPort {
  search(query: string, limit?: number): Promise<SearchResult[]>;
}

export class NotConfiguredSearch implements WebSearchPort {
  async search(): Promise<SearchResult[]> {
    throw new Error("Web search is not configured. Add a search provider and key (see docs/PENDING.md).");
  }
}
