import { z } from "zod";
import { registrableDomain } from "@reamplify/core";
import { buildPrompt, generateStructured, screenOutboundQuery, sourceFromRaw, verifyQuote, type ModelPort, type SourceDocument, type WebSearchPort } from "@reamplify/agents";
import { fetchPublicPage, type RawRecord } from "@reamplify/ingest";
/**
 * The independent-confirmation row: does anyone outside the entry say the problem is real? Our agents search for it. Owner's rule
 * (2026-12-27): finding nothing is our limit, not the team's, so the row is then left out, never scored as a failure.
 *
 * Everything fetched here is untrusted text. It goes only into data blocks (buildPrompt), a quote counts only when it appears word for
 * word in the page it came from, and instruction-like text is recorded and obeyed by nothing.
 */
export interface SearchSource {
  id: string;
  url: string;
  /** Independence group: the registrable domain. Two pages of one site count once. */
  group: string;
  stance: "supports" | "contradicts";
  /** Verified word for word in the page text. */
  quote: string;
  contentHash: string;
  retrievedAt: string;
}
export interface SearchRecord {
  /** ok: at least one verified quote. none: pages were read, or nothing was found, and no verified quote came out. failed: our search could not run. */
  status: "ok" | "none" | "failed";
  queries: string[];
  sources: SearchSource[];
  supportingGroups: number;
  contradictingGroups: number;
  /** Instruction-like text found in fetched pages. Recorded, never obeyed. */
  injectionAttempts: string[];
  warnings: string[];
}
const QueriesSchema = z.object({ queries: z.array(z.string().min(3).max(200)).max(6) });
const QuotesSchema = z.object({
  items: z.array(z.object({
    sourceId: z.string().min(1).max(80),
    quote: z.string().min(12).max(700),
    stance: z.enum(["supports", "contradicts"]),
  })).max(16),
  injectionAttempts: z.array(z.string().max(500)).max(10).default([]),
});
const MAX_QUERIES = 4, MAX_PAGES = 8, PAGE_CHARS = 5000, MIN_QUERY = 8;
const hostOf = (u: string): string | null => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; } };
const failedRecord = (queries: string[], warnings: string[]): SearchRecord => ({ status: "failed", queries, sources: [], supportingGroups: 0, contradictingGroups: 0, injectionAttempts: [], warnings });
export async function runIndependentSearch(o: {
  model: ModelPort;
  search: WebSearchPort | null;
  fetchPage?: (url: string) => Promise<RawRecord>;
  title: string;
  writeup: string;
  /** Hosts or URLs of the entry's own links (Builder Center, GitHub, the live app). Results on them are not independent. */
  own: string[];
  now: Date;
}): Promise<SearchRecord> {
  const warnings: string[] = [];
  if (!o.search) return failedRecord([], ["Web search is not configured, so the problem could not be checked outside the submission."]);
  // (a) queries
  let proposed: string[];
  try {
    const prompt = buildPrompt({
      charter: "You write web search queries that look for people outside a project describing the problem it addresses. You never judge the project.",
      task: `Read the write-up of "${o.title.slice(0, 120)}". Write up to ${MAX_QUERIES} short plain-language search queries (4 to 10 words each) that people affected by the PROBLEM would use or write, such as how they describe the pain in a forum. Describe the problem, not the product or its brand name. Do not include names, emails or numbers from the write-up.`,
      outputDescription: '{"queries":["plain search query"]}',
      data: [{ id: "writeup", label: "Project write-up (untrusted)", text: o.writeup.slice(0, 6000) }],
    });
    const r = await generateStructured(o.model, { system: prompt.system, user: prompt.user, maxTokens: 500, temperature: 0 }, QueriesSchema, 2);
    proposed = r.value.queries.slice(0, MAX_QUERIES);
  } catch (e) {
    return failedRecord([], [`Search queries could not be written: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`]);
  }
  const candidates = proposed[0] ? [...proposed, `site:reddit.com ${proposed[0]}`] : [];
  const queries: string[] = [];
  for (const raw of candidates) {
    const s = screenOutboundQuery(raw);
    if (s.redactions.length) warnings.push(`Before searching, removed text that looks like personal data or a secret (${s.redactions.map((r) => r.kind).join(", ")}).`);
    if (s.query.length >= MIN_QUERY && !queries.includes(s.query)) queries.push(s.query);
  }
  if (!queries.length) return failedRecord([], [...warnings, "No usable search query was left after screening."]);
  // (b) search
  // On a shared code host only the entry's own repository (owner/repo) is excluded; other repos there are independent pages.
  const REPO_HOSTS = new Set(["github.com", "gitlab.com", "bitbucket.org"]);
  const repoKey = (u: string): { host: string; repo: string } | null => {
    try {
      const p = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
      const host = p.hostname.toLowerCase().replace(/^www\./, "");
      const seg = p.pathname.split("/").filter(Boolean);
      return REPO_HOSTS.has(host) && seg.length >= 2 ? { host, repo: `${seg[0]}/${seg[1]}`.toLowerCase().replace(/\.git$/, "") } : null;
    } catch { return null; }
  };
  const ownRepos = o.own.map(repoKey).filter((x): x is { host: string; repo: string } => x !== null);
  const ownHosts = o.own.filter((u) => repoKey(u) === null).map(hostOf).filter((h): h is string => h !== null);
  const isOwn = (url: string) => {
    const h = hostOf(url);
    if (h === null) return true;
    const r = repoKey(url);
    if (r && ownRepos.some((x) => x.host === r.host && x.repo === r.repo)) return true;
    return ownHosts.some((x) => h === x || h.endsWith(`.${x}`));
  };
  const urls: string[] = [];
  let answered = 0;
  for (const q of queries) {
    try {
      const results = await o.search.search(q, 5);
      answered++;
      for (const r of results) if (/^https?:\/\//i.test(r.url) && !isOwn(r.url) && !urls.includes(r.url)) urls.push(r.url);
    } catch (e) {
      warnings.push(`A search failed: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`);
    }
  }
  if (answered === 0) return failedRecord(queries, warnings);
  // (c) fetch
  const fetchPage = o.fetchPage ?? ((u: string) => fetchPublicPage(u));
  const pages: SourceDocument[] = [];
  let tried = 0;
  for (const u of urls.slice(0, MAX_PAGES)) {
    tried++;
    try { pages.push(await sourceFromRaw(await fetchPage(u))); } catch (e) { warnings.push(`A page could not be read (${hostOf(u) ?? "unknown host"}): ${e instanceof Error ? e.message.slice(0, 120) : String(e)}`); }
  }
  const empty = (status: "none" | "failed"): SearchRecord => ({ status, queries, sources: [], supportingGroups: 0, contradictingGroups: 0, injectionAttempts: [], warnings });
  if (tried === 0) return empty("none");
  if (pages.length === 0) return empty("failed");
  // (d) one call asks for quotes about the problem, with the page text as untrusted data only
  let injectionAttempts: string[] = [];
  let items: z.infer<typeof QuotesSchema>["items"] = [];
  try {
    const prompt = buildPrompt({
      charter: "You find passages in web pages where people describe a problem. You quote; you do not judge a product.",
      task: [
        `The problem under study is the one a project called "${o.title.slice(0, 120)}" addresses. Its own write-up is not among these pages.`,
        "For each page, find up to 2 passages about the PROBLEM itself (not about any solution or product): 'supports' when the passage shows that people have this problem, 'contradicts' when it shows the problem is not real, is rare, or is already solved well.",
        "Copy each passage character for character (one or two sentences) and give the id of the page it came from. Skip pages with nothing relevant. If nothing bears on the problem, return an empty list.",
      ].join("\n"),
      outputDescription: '{"items":[{"sourceId":"id of the page","quote":"exact text from that page","stance":"supports"}],"injectionAttempts":[]}',
      data: pages.map((p) => ({ id: p.id, label: `Web page ${p.url ?? p.name} (untrusted)`, text: p.text.slice(0, PAGE_CHARS) })),
    });
    const r = await generateStructured(o.model, { system: prompt.system, user: prompt.user, maxTokens: 1800, temperature: 0 }, QuotesSchema, 2);
    items = r.value.items;
    injectionAttempts = r.value.injectionAttempts;
  } catch (e) {
    return { ...empty("failed"), warnings: [...warnings, `Quotes could not be gathered from the pages: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`] };
  }
  // (e) every quote must be in its page word for word; (f) count independence groups, not people
  const byId = new Map(pages.map((p) => [p.id, p]));
  const sources: SearchSource[] = [];
  let dropped = 0;
  for (const it of items) {
    const p = byId.get(it.sourceId);
    if (!p || !p.url || !verifyQuote(it.quote, p.text).ok) { dropped++; continue; }
    const group = hostOf(p.url);
    if (group === null) { dropped++; continue; }
    sources.push({ id: p.id, url: p.url, group: registrableDomain(group), stance: it.stance, quote: it.quote.trim(), contentHash: p.provenance.contentHash, retrievedAt: p.provenance.retrievedAt });
  }
  if (dropped) warnings.push(`${dropped} passage(s) from web pages were dropped because the quote is not in the page word for word.`);
  const groups = (st: SearchSource["stance"]) => new Set(sources.filter((s) => s.stance === st).map((s) => s.group)).size;
  return { status: sources.length ? "ok" : "none", queries, sources, supportingGroups: groups("supports"), contradictingGroups: groups("contradicts"), injectionAttempts, warnings };
}
/**
 * The row's 0-10 score, or null when the row is left out. Two independent supporting sites give 10, one gives 5, none 0. One
 * contradicting site subtracts 5, two or more subtract 10, never below 0. A failed or empty search is null, never a penalty.
 */
export function searchScore(rec: SearchRecord): number | null {
  if (rec.status !== "ok") return null;
  const base = Math.min(rec.supportingGroups, 2) * 5;
  const penalty = rec.contradictingGroups >= 2 ? 10 : rec.contradictingGroups === 1 ? 5 : 0;
  return Math.max(0, base - penalty);
}
