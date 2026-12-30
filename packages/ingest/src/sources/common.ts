import { parse } from "node-html-parser";
import { sha256Hex } from "@reamplify/core";
/**
 * One public post, reduced to what the product needs: where it is, what it says (a short excerpt), and how much attention it got.
 * Author names and profile links are never kept. The link is the attribution.
 */
export interface CorpusItem {
  id: string;
  source: "hackernews" | "stackexchange" | "github" | "livelab";
  externalId: string;
  url: string;
  title: string;
  /** Plain text, at most MAX_EXCERPT characters. A short excerpt with a link, not a copy of the post. */
  excerpt: string;
  tags: string[];
  signals: { score?: number; comments?: number; views?: number };
  postedAt: string;
  retrievedAt: string;
  contentHash: string;
  /** What the source's terms say, as read when the adapter was written. Never blank: "unknown" when unchecked. */
  termsNote: string;
}
export interface FetchResult {
  items: CorpusItem[];
  /** The source asked us to wait this many seconds before the next call. */
  backoffSeconds?: number;
}
export const MAX_EXCERPT = 600;
/** The source refused the call or is rate limiting us. The collector stops that source for now and says why. */
export class SourceError extends Error {
  constructor(message: string, readonly retryAfterSeconds?: number) {
    super(message);
  }
}
export function htmlToText(html: string): string {
  return parse(`<div>${html}</div>`).textContent.replace(/\s+/g, " ").trim();
}
export function clip(text: string, max = MAX_EXCERPT): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}\u2026`;
}
export async function makeItem(
  base: Omit<CorpusItem, "id" | "contentHash" | "excerpt"> & { excerpt: string },
): Promise<CorpusItem> {
  const excerpt = clip(base.excerpt);
  return {
    ...base,
    excerpt,
    id: `${base.source}_${(await sha256Hex(`${base.source}|${base.externalId}`)).slice(0, 20)}`,
    contentHash: await sha256Hex(`${base.title}\n${excerpt}`),
  };
}
export type FetchLike = typeof fetch;