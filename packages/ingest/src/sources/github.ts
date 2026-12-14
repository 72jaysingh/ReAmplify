import { SourceError, clip, makeItem, type CorpusItem, type FetchLike, type FetchResult } from "./common.js";
/**
 * GitHub issue search (REST). Search is limited to 10 requests a minute without a token and 30 with one (GitHub docs).
 * Issue text belongs to its authors and falls under each repository's licence, so only a short excerpt and the link are kept, and no user name.
 */
export const GH_TERMS = "GitHub REST API issue search. Issue text is under each repository's own terms and licence, which are not checked per repository. Only a short excerpt and the link are kept. Not yet checked with the owners.";
export interface GitHubOptions {
  /** A GitHub search query. The adapter adds is:issue and is:public. */
  query: string;
  limit?: number;
  token?: string;
  fetchImpl?: FetchLike;
  now?: Date;
}
interface Issue { id?: number; html_url?: string; title?: string; body?: string | null; comments?: number; created_at?: string; repository_url?: string; labels?: ({ name?: string } | string)[]; reactions?: { total_count?: number }; pull_request?: unknown }
export async function fetchGitHubIssues(o: GitHubOptions): Promise<FetchResult> {
  const f = o.fetchImpl ?? fetch;
  const q = `${o.query} is:issue is:public`;
  const url = `https://api.github.com/search/issues?${new URLSearchParams({ q, sort: "reactions", order: "desc", per_page: String(Math.min(o.limit ?? 20, 50)) })}`;
  const res = await f(url, { headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "ReAmplify-research", ...(o.token ? { authorization: `Bearer ${o.token}` } : {}) } });
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get("x-ratelimit-reset") ?? 0);
    const wait = res.headers.get("retry-after") ? Number(res.headers.get("retry-after")) : reset ? Math.max(1, reset - Math.floor(Date.now() / 1000)) : 60;
    throw new SourceError("GitHub search is rate limited.", wait);
  }
  if (!res.ok) throw new SourceError(`GitHub search failed (HTTP ${res.status}).`);
  const body = (await res.json()) as { items?: Issue[] };
  const now = (o.now ?? new Date()).toISOString();
  const items: CorpusItem[] = [];
  for (const i of body.items ?? []) {
    if (!i.id || !i.html_url || !i.title || !i.created_at || i.pull_request) continue;
    const repo = (i.repository_url ?? "").replace("https://api.github.com/repos/", "");
    items.push(await makeItem({
      source: "github",
      externalId: String(i.id),
      url: i.html_url,
      title: clip(i.title, 200),
      excerpt: i.body ? i.body.replace(/```[\s\S]*?```/g, " ").replace(/!?\[[^\]]*\]\([^)]*\)/g, " ").replace(/<[^>]+>/g, " ") : i.title,
      tags: [...(repo ? [repo] : []), ...(i.labels ?? []).map((l) => (typeof l === "string" ? l : l.name ?? "")).filter(Boolean)],
      signals: { ...(i.reactions?.total_count != null ? { score: i.reactions.total_count } : {}), ...(i.comments != null ? { comments: i.comments } : {}) },
      postedAt: i.created_at,
      retrievedAt: now,
      termsNote: GH_TERMS,
    }));
  }
  return { items };
}