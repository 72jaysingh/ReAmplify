import { SourceError, clip, htmlToText, makeItem, type CorpusItem, type FetchLike, type FetchResult } from "./common.js";
/**
 * Stack Exchange API v2.3. Without a key the quota is small (300 a day was observed). With a key from Stack Apps it is 10,000 a day (per their docs).
 * Posts are licensed CC BY-SA, which needs attribution: the link to the post is kept for that, and no author name or profile is stored.
 */
export const SE_TERMS = "Stack Exchange API. Post content is CC BY-SA (the licence is read from each item); attribution is the link to the post. The API terms ask apps to respect the quota and the backoff field. Not yet checked with the owners.";
export interface StackExchangeOptions {
  query: string;
  /** For example stackoverflow, softwarerecs, superuser, workplace. */
  site: string;
  limit?: number;
  key?: string;
  fetchImpl?: FetchLike;
  now?: Date;
}
interface Q { question_id?: number; title?: string; body?: string; link?: string; score?: number; answer_count?: number; view_count?: number; tags?: string[]; creation_date?: number; content_license?: string }
export async function fetchStackExchange(o: StackExchangeOptions): Promise<FetchResult> {
  const f = o.fetchImpl ?? fetch;
  const params = new URLSearchParams({ order: "desc", sort: "votes", q: o.query, site: o.site, pagesize: String(Math.min(o.limit ?? 20, 50)), filter: "withbody", ...(o.key ? { key: o.key } : {}) });
  const res = await f(`https://api.stackexchange.com/2.3/search/advanced?${params}`, { headers: { accept: "application/json", "user-agent": "ReAmplify-research (open source)" } });
  const body = (await res.json().catch(() => ({}))) as { items?: Q[]; backoff?: number; error_id?: number; error_message?: string };
  if (!res.ok) {
    throw new SourceError(`Stack Exchange refused the call (HTTP ${res.status}${body.error_message ? `: ${body.error_message}` : ""}).`, res.status === 400 && body.error_id === 502 ? 600 : undefined);
  }
  const now = (o.now ?? new Date()).toISOString();
  const items: CorpusItem[] = [];
  for (const q of body.items ?? []) {
    if (!q.question_id || !q.title || !q.link || !q.creation_date) continue;
    items.push(await makeItem({
      source: "stackexchange",
      externalId: `${o.site}:${q.question_id}`,
      url: q.link,
      title: clip(htmlToText(q.title), 200),
      excerpt: q.body ? htmlToText(q.body) : htmlToText(q.title),
      tags: [o.site, ...(q.tags ?? [])],
      signals: { ...(q.score != null ? { score: q.score } : {}), ...(q.answer_count != null ? { comments: q.answer_count } : {}), ...(q.view_count != null ? { views: q.view_count } : {}) },
      postedAt: new Date(q.creation_date * 1000).toISOString(),
      retrievedAt: now,
      termsNote: `${SE_TERMS} Licence on this item: ${q.content_license ?? "not given"}.`,
    }));
  }
  return { items, ...(body.backoff ? { backoffSeconds: body.backoff } : {}) };
}