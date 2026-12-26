import { sha256Hex } from "@reamplify/core";
import { SourceError, clip, htmlToText, type FetchLike } from "./common.js";
/**
 * Related publications from Crossref's public REST API (api.crossref.org/works). No key and no sign-in.
 * Built from a real response saved in data/imports/crossref-sample.json (checked 2026-12-26).
 *
 * A match is a lead, never evidence: Crossref matches words, not meaning, so a listed paper may not support the problem at all.
 * Every lead says so (countsAsEvidence: false) and keeps where it came from.
 *
 * Crossref etiquette (github.com/CrossRef/rest-api-doc, "Etiquette"): cache results, identify the tool in the User-Agent and give a
 * mailto contact when one is configured. Crossref states it claims no ownership of individual metadata items and that they may be cached.
 */
export const CROSSREF_TERMS = "Crossref REST API, free public service. Crossref asserts no ownership of individual bibliographic metadata items and allows caching (Crossref REST API documentation, Metadata License). Abstracts belong to their publishers: only a short excerpt is kept.";
export interface PublicationLead {
  doi: string;
  title: string;
  year: number | null;
  /** The DOI link, which resolves to the publisher's page. */
  url: string;
  venue: string | null;
  type: string | null;
  /** Up to 300 characters of the abstract, when Crossref has one. */
  abstractExcerpt: string | null;
  /** The query words found in the title. Shown so a reader can judge how loose the match is. */
  matchedTerms: string[];
  countsAsEvidence: false;
}
export interface CrossrefLookup {
  query: string;
  leads: PublicationLead[];
  /** How many records Crossref returned before ReAmplify dropped loose matches. */
  examined: number;
  provenance: { sourceName: "Crossref REST API"; accessMethod: "public-api"; requestUrl: string; retrievedAt: string; contentHash: string; termsNote: string };
}
interface Work { DOI?: string; title?: string[]; published?: { "date-parts"?: number[][] }; abstract?: string; type?: string; "container-title"?: string[] }
const STOP = new Set("the a an and to of for from that with how can is are this they it their them have has who when because each its by or in on at as often every much after only do not but into".split(" "));
/** Up to 14 distinct content words from a problem statement: the words sent to Crossref. Links, e-mail addresses and numbers are left out. */
export function publicationKeywords(text: string): string {
  const words = text.toLowerCase().replace(/https?:\/\/\S+|\S+@\S+|\d+/g, " ").match(/[\p{L}\p{M}]+/gu) ?? [];
  return [...new Set(words.filter((w) => !STOP.has(w)))].slice(0, 14).join(" ").slice(0, 180);
}
const terms = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []).filter((w) => !STOP.has(w)).map((w) => (w.length > 4 ? w.replace(/s$/, "") : w)));
/**
 * Keeps a record only when a query word is in its title and enough query words appear in its title or abstract
 * (40% of the query, between 1 and 5 words). The same rule as the owner's UI design, so loose matches are dropped, not ranked low.
 */
export function rankWorks(works: Work[], query: string, limit = 5): { work: Work; matched: string[] }[] {
  const q = [...terms(query)];
  const threshold = Math.min(5, Math.max(1, Math.ceil(q.length * 0.4)));
  return works
    .filter((w) => w.title?.[0] && w.DOI)
    .map((w) => {
      const title = terms(w.title![0]!);
      const abstract = terms(htmlToText(w.abstract ?? ""));
      const matched = q.filter((x) => title.has(x));
      const overlap = q.filter((x) => title.has(x) || abstract.has(x)).length;
      return { work: w, matched, overlap, score: matched.length * 2 + overlap };
    })
    .filter((x) => x.matched.length > 0 && x.overlap >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ work, matched }) => ({ work, matched }));
}
export interface CrossrefOptions {
  query: string;
  fetchImpl?: FetchLike;
  now?: Date;
  /** A contact address for Crossref's polite pool. Optional. */
  mailto?: string;
  limit?: number;
  signal?: AbortSignal;
}
export async function fetchCrossref(o: CrossrefOptions): Promise<CrossrefLookup> {
  const query = o.query.trim().slice(0, 180);
  if (!query) throw new SourceError("Enter a few search terms first.");
  const f = o.fetchImpl ?? fetch;
  const params = new URLSearchParams({ rows: "25", select: "title,DOI,published,abstract,type,container-title", "query.bibliographic": query });
  const requestUrl = `https://api.crossref.org/works?${params}`;
  const ua = `ReAmplify/1.0 (https://reamplify.amplify.app${o.mailto ? `; mailto:${o.mailto}` : ""})`;
  const res = await f(o.mailto ? `${requestUrl}&mailto=${encodeURIComponent(o.mailto)}` : requestUrl, { headers: { accept: "application/json", "user-agent": ua }, ...(o.signal ? { signal: o.signal } : {}) });
  if (res.status === 429) throw new SourceError("Crossref is limiting requests right now. Try again in a minute.", Number(res.headers.get("retry-after") ?? 60));
  if (!res.ok) throw new SourceError(`Crossref did not answer (HTTP ${res.status}).`);
  const raw = await res.text();
  let body: { status?: string; message?: { items?: Work[] } };
  try { body = JSON.parse(raw) as typeof body; } catch { throw new SourceError("Crossref sent a response that is not JSON."); }
  if (body.status !== "ok" || !Array.isArray(body.message?.items)) throw new SourceError("Crossref sent an unexpected response.");
  const works = body.message!.items!;
  const leads: PublicationLead[] = rankWorks(works, query, o.limit ?? 5).map(({ work, matched }) => {
    const year = work.published?.["date-parts"]?.[0]?.[0];
    const abs = work.abstract ? htmlToText(work.abstract).replace(/^abstract\s*/i, "") : "";
    return {
      doi: work.DOI!,
      title: clip(work.title![0]!, 300),
      year: typeof year === "number" ? year : null,
      url: `https://doi.org/${encodeURI(work.DOI!).replace(/#/g, "%23").replace(/\?/g, "%3F")}`,
      venue: work["container-title"]?.[0] ? clip(work["container-title"][0], 200) : null,
      type: work.type ?? null,
      abstractExcerpt: abs ? clip(abs, 300) : null,
      matchedTerms: matched,
      countsAsEvidence: false,
    };
  });
  return {
    query, leads, examined: works.length,
    provenance: { sourceName: "Crossref REST API", accessMethod: "public-api", requestUrl, retrievedAt: (o.now ?? new Date()).toISOString(), contentHash: await sha256Hex(raw), termsNote: CROSSREF_TERMS },
  };
}
