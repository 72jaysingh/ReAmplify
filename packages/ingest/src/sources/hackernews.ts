import { SourceError, clip, htmlToText, makeItem, type CorpusItem, type FetchLike, type FetchResult } from "./common.js";
/** Hacker News through Algolia's public search API (hn.algolia.com/api). No key. Reported limit: 10,000 requests an hour per IP (third-party docs). */
export const HN_TERMS = "Hacker News posts through Algolia's free search API. No licence for reuse was found, so only a short excerpt and a link are kept. Limit reported by third-party docs: 10,000 requests an hour per IP. Not yet checked with the owners.";
export interface HackerNewsOptions {
  query: string;
  /** "story" or "ask_hn" or "show_hn". Defaults to story. */
  tags?: string;
  limit?: number;
  fetchImpl?: FetchLike;
  now?: Date;
}
interface Hit { objectID?: string; title?: string | null; story_text?: string | null; points?: number | null; num_comments?: number | null; created_at?: string; _tags?: string[] }
export async function fetchHackerNews(o: HackerNewsOptions): Promise<FetchResult> {
  const f = o.fetchImpl ?? fetch;
  const url = `https://hn.algolia.com/api/v1/search?${new URLSearchParams({ query: o.query, tags: o.tags ?? "story", hitsPerPage: String(Math.min(o.limit ?? 20, 50)) })}`;
  const res = await f(url, { headers: { accept: "application/json", "user-agent": "ReAmplify-research (open source)" } });
  if (res.status === 429 || res.status === 403) throw new SourceError(`Hacker News search refused the call (HTTP ${res.status}).`, Number(res.headers.get("retry-after") ?? 60));
  if (!res.ok) throw new SourceError(`Hacker News search failed (HTTP ${res.status}).`);
  const body = (await res.json()) as { hits?: Hit[] };
  const now = (o.now ?? new Date()).toISOString();
  const items: CorpusItem[] = [];
  for (const h of body.hits ?? []) {
    if (!h.objectID || !h.title || !h.created_at) continue;
    const text = h.story_text ? htmlToText(h.story_text) : "";
    items.push(await makeItem({
      source: "hackernews",
      externalId: h.objectID,
      url: `https://news.ycombinator.com/item?id=${h.objectID}`,
      title: clip(h.title, 200),
      excerpt: text || h.title,
      tags: (h._tags ?? []).filter((t) => !t.startsWith("author_") && !t.startsWith("story_")),
      signals: { ...(h.points != null ? { score: h.points } : {}), ...(h.num_comments != null ? { comments: h.num_comments } : {}) },
      postedAt: h.created_at,
      retrievedAt: now,
      termsNote: HN_TERMS,
    }));
  }
  return { items };
}