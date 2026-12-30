import type { Pool } from "pg";
import { canonicalizeProblem, overlap, plainWords, tokenize, screenOutboundQuery, type Dossier, type DossierEvidence, type DossierSource, type ModelPort, type ReusableResearch } from "@reamplify/agents";
import { fetchGitHubIssues, fetchHackerNews, fetchStackExchange, SourceError, type CorpusItem } from "@reamplify/ingest";
import { sha256Hex, type ProblemRecord } from "@reamplify/core";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Store } from "./store.js";
/**
 * The shared library has two parts.
 * 1. A corpus of public posts collected from Hacker News, Stack Exchange and GitHub: a short excerpt and a link each, no author.
 * 2. Topics: public evidence found while researching earlier problems, filed under a neutral one-sentence description.
 *    A topic never holds a user's own text, their imported records, or anything that looks like personal data.
 */
export const LIBRARY_ORG = "library";
export const TOPICS = "topics";
export const TOPIC_MAX_AGE_DAYS = 30;
// ---------- corpus ----------
export interface CorpusStats { total: number; bySource: Record<string, number>; lastRetrievedAt?: string }
export interface CorpusIndex {
  upsertMany(items: CorpusItem[]): Promise<number>;
  search(query: string, limit: number): Promise<CorpusItem[]>;
  stats(): Promise<CorpusStats>;
}
/** The words of a statement that are worth searching for, at most 12. */
export function searchTerms(text: string): string[] {
  return tokenize(text).filter((t) => /^[a-z0-9]+$/.test(t)).slice(0, 12);
}
function matchCount(item: CorpusItem, terms: string[]): number {
  const have = new Set(tokenize(`${item.title} ${item.excerpt}`));
  return terms.filter((t) => have.has(t)).length;
}
/** Keeps an item only when enough of the query's words appear in it, so one common word does not bring in unrelated posts. */
function enough(count: number, terms: number): boolean {
  return count >= Math.min(3, Math.max(1, Math.ceil(terms * 0.4)));
}
export class MemoryCorpus implements CorpusIndex {
  protected items = new Map<string, CorpusItem>();
  async upsertMany(items: CorpusItem[]) {
    for (const i of items) this.items.set(i.id, i);
    await this.persist();
    return items.length;
  }
  protected async persist(): Promise<void> {}
  async search(query: string, limit: number) {
    const terms = searchTerms(query);
    if (terms.length === 0) return [];
    return [...this.items.values()]
      .map((i) => ({ i, n: matchCount(i, terms) }))
      .filter((x) => enough(x.n, terms.length))
      .sort((a, b) => b.n - a.n || (b.i.signals.score ?? 0) - (a.i.signals.score ?? 0))
      .slice(0, limit)
      .map((x) => x.i);
  }
  async stats(): Promise<CorpusStats> {
    const bySource: Record<string, number> = {};
    let last: string | undefined;
    for (const i of this.items.values()) {
      bySource[i.source] = (bySource[i.source] ?? 0) + 1;
      if (!last || i.retrievedAt > last) last = i.retrievedAt;
    }
    return { total: this.items.size, bySource, ...(last ? { lastRetrievedAt: last } : {}) };
  }
}
/** Local mode: the same index, kept in one JSON file so it survives a restart. */
export class FileCorpus extends MemoryCorpus {
  private loaded = false;
  constructor(private readonly path: string) { super(); }
  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      for (const i of JSON.parse(await readFile(this.path, "utf8")) as CorpusItem[]) this.items.set(i.id, i);
    } catch { /* no file yet */ }
  }
  override async upsertMany(items: CorpusItem[]) { await this.load(); return super.upsertMany(items); }
  override async search(q: string, limit: number) { await this.load(); return super.search(q, limit); }
  override async stats() { await this.load(); return super.stats(); }
  protected override async persist() {
    await mkdir(dirname(this.path), { recursive: true });
    await writeFile(this.path, JSON.stringify([...this.items.values()]), "utf8");
  }
}
export class PostgresCorpus implements CorpusIndex {
  constructor(private readonly pool: () => Promise<Pool>) {}
  async upsertMany(items: CorpusItem[]) {
    const pool = await this.pool();
    let n = 0;
    for (const i of items) {
      await pool.query(
        `insert into public.corpus_items (id, source, external_id, url, title, excerpt, tags, signals, posted_at, retrieved_at, content_hash, terms_note)
         values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12)
         on conflict (source, external_id) do update set title = excluded.title, excerpt = excluded.excerpt, tags = excluded.tags, signals = excluded.signals,
           retrieved_at = excluded.retrieved_at, content_hash = excluded.content_hash, terms_note = excluded.terms_note`,
        [i.id, i.source, i.externalId, i.url, i.title, i.excerpt, i.tags, JSON.stringify(i.signals), i.postedAt, i.retrievedAt, i.contentHash, i.termsNote],
      );
      n++;
    }
    return n;
  }
  async search(query: string, limit: number) {
    const terms = searchTerms(query);
    if (terms.length === 0) return [];
    // Postgres stems words itself, so it gets plain words. The stemmed terms are used afterwards to count matches.
    const words = plainWords(query).slice(0, 12);
    const r = await (await this.pool()).query(
      `select id, source, external_id, url, title, excerpt, tags, signals, posted_at, retrieved_at, content_hash, terms_note
       from public.corpus_items where search @@ to_tsquery('english', $1)
       order by ts_rank(search, to_tsquery('english', $1)) desc, coalesce((signals->>'score')::int, 0) desc limit $2`,
      [words.join(" | "), limit * 4],
    );
    const items = r.rows.map(rowToItem);
    return items.map((i) => ({ i, n: matchCount(i, terms) })).filter((x) => enough(x.n, terms.length)).sort((a, b) => b.n - a.n).slice(0, limit).map((x) => x.i);
  }
  async stats(): Promise<CorpusStats> {
    const pool = await this.pool();
    const by = await pool.query("select source, count(*)::int as n, max(retrieved_at) as last from public.corpus_items group by source");
    const bySource: Record<string, number> = {};
    let total = 0;
    let last: string | undefined;
    for (const row of by.rows) {
      bySource[row.source] = row.n;
      total += row.n;
      const l = new Date(row.last).toISOString();
      if (!last || l > last) last = l;
    }
    return { total, bySource, ...(last ? { lastRetrievedAt: last } : {}) };
  }
}
function rowToItem(r: Record<string, unknown>): CorpusItem {
  return {
    id: String(r.id), source: r.source as CorpusItem["source"], externalId: String(r.external_id), url: String(r.url), title: String(r.title), excerpt: String(r.excerpt),
    tags: (r.tags as string[]) ?? [], signals: (r.signals as CorpusItem["signals"]) ?? {}, postedAt: new Date(r.posted_at as string).toISOString(),
    retrievedAt: new Date(r.retrieved_at as string).toISOString(), contentHash: String(r.content_hash), termsNote: String(r.terms_note),
  };
}
/** A collected post, shaped as a documented problem record so the research agents can cite it and its quotes can be checked. */
export function corpusItemToRecord(i: CorpusItem): ProblemRecord {
  return {
    id: `lib_${i.id}`,
    title: i.title,
    statement: i.excerpt === i.title ? i.title : `${i.title}. ${i.excerpt}`,
    kind: "documented_observation",
    provenance: [{ sourceId: i.source, sourceName: SOURCE_NAMES[i.source], sourceUrl: i.url, accessMethod: "official-api", retrievedAt: i.retrievedAt, contentHash: i.contentHash, licenseNote: i.termsNote }],
    tags: i.tags,
    createdAt: i.postedAt,
  };
}
const SOURCE_NAMES: Record<CorpusItem["source"], string> = { hackernews: "Hacker News", stackexchange: "Stack Exchange", github: "GitHub issues", livelab: "Live Lab" };
// ---------- collection ----------
export interface CollectPlan { hackernews: string[]; stackexchange: { site: string; query: string }[]; github: string[] }
/** Phrases people use when they describe an unmet need. A starting point, to be tuned from what the library returns. */
export const DEFAULT_PLAN: CollectPlan = {
  hackernews: ["I wish there was", "why is there no", "Ask HN: how do you deal with", "frustrating workflow", "tedious manual process"],
  stackexchange: [
    { site: "softwarerecs", query: "wish there was" }, { site: "softwarerecs", query: "tool to automate" },
    { site: "workplace", query: "tedious" }, { site: "superuser", query: "manually every day" },
  ],
  github: ['"would be great if" label:enhancement', '"I wish" label:feature-request', '"manually" label:enhancement comments:>3'],
};
/** Turns a list of topics into a plan: each topic is searched on every source. */
export function planForTopics(topics: string[]): CollectPlan {
  const clean = topics.map((t) => t.trim()).filter((t) => t.length >= 3 && t.length <= 80).slice(0, 20);
  return {
    hackernews: clean,
    stackexchange: clean.flatMap((q) => [{ site: "softwarerecs", query: q }, { site: "workplace", query: q }]),
    github: clean.map((q) => `${q} label:enhancement`),
  };
}
export interface CollectReport { added: number; bySource: Record<string, number>; stopped: { source: string; reason: string; retryAfterSeconds?: number }[] }
export interface CollectKeys { stackexchangeKey?: string; githubToken?: string }
/** Runs one pass over the plan. A source that refuses is stopped for this pass, and the others carry on. */
export async function collect(index: CorpusIndex, plan: CollectPlan = DEFAULT_PLAN, keys: CollectKeys = {}, perQuery = 20): Promise<CollectReport> {
  const report: CollectReport = { added: 0, bySource: {}, stopped: [] };
  const stopped = new Set<string>();
  const run = async (source: string, job: () => Promise<{ items: CorpusItem[] }>) => {
    if (stopped.has(source)) return;
    try {
      const { items } = await job();
      const n = await index.upsertMany(items);
      report.added += n;
      report.bySource[source] = (report.bySource[source] ?? 0) + n;
    } catch (e) {
      stopped.add(source);
      report.stopped.push({ source, reason: e instanceof Error ? e.message : String(e), ...(e instanceof SourceError && e.retryAfterSeconds ? { retryAfterSeconds: e.retryAfterSeconds } : {}) });
    }
  };
  for (const q of plan.hackernews) await run("hackernews", () => fetchHackerNews({ query: q, limit: perQuery }));
  for (const q of plan.stackexchange) await run("stackexchange", () => fetchStackExchange({ query: q.query, site: q.site, limit: perQuery, ...(keys.stackexchangeKey ? { key: keys.stackexchangeKey } : {}) }));
  for (const q of plan.github) await run("github", () => fetchGitHubIssues({ query: q, limit: perQuery, ...(keys.githubToken ? { token: keys.githubToken } : {}) }));
  return report;
}
// ---------- topics (earlier research, reused) ----------
export interface LibraryTopic {
  id: string;
  canonical: string;
  createdAt: string;
  refreshedAt: string;
  reuseCount: number;
  outcome: { verdict: string; lowerBound: number; upperBound: number; coverage: number; rubricId: string; rubricVersion: number };
  evidence: DossierEvidence[];
  sources: DossierSource[];
}
const PRIVATE_ACCESS = new Set(["user-import", "user-entered"]);
/** Public evidence only: nothing from the user's own records, and nothing that carries a redaction. */
export function publicEvidence(d: Dossier): { evidence: DossierEvidence[]; sources: DossierSource[] } {
  const evidence = d.evidence.filter((e) => {
    if (e.role === "problem-record" || !e.countsAsEvidence) return false;
    const prov = e.evidence.provenance[0];
    if (!prov || PRIVATE_ACCESS.has(prov.accessMethod)) return false;
    return screenOutboundQuery(`${e.evidence.claim} ${e.evidence.quote ?? ""}`).redactions.length === 0;
  });
  const urls = new Set(evidence.map((e) => e.evidence.provenance[0]?.sourceUrl).filter(Boolean));
  return { evidence, sources: d.sources.filter((s) => !PRIVATE_ACCESS.has(s.accessMethod) && (!s.url || urls.has(s.url))) };
}
export function topicMatch(statement: string, topics: LibraryTopic[], now: Date, minScore = 0.45, minShared = 4): { topic: LibraryTopic; score: number } | null {
  const q = tokenize(statement);
  let best: { topic: LibraryTopic; score: number } | null = null;
  for (const t of topics) {
    const ageDays = (now.getTime() - new Date(t.refreshedAt).getTime()) / 86_400_000;
    if (ageDays > TOPIC_MAX_AGE_DAYS) continue;
    const o = overlap(q, tokenize(t.canonical));
    if (o.shared < minShared || o.score < minScore) continue;
    if (!best || o.score > best.score) best = { topic: t, score: o.score };
  }
  return best;
}
export const toReusable = (t: LibraryTopic): ReusableResearch => ({ topicId: t.id, summary: t.canonical, researchedAt: t.refreshedAt, evidence: t.evidence, sources: t.sources });
/** Files the public part of a dossier under a neutral description. Returns null (and stores nothing) when no safe description or no public evidence exists. */
export async function contribute(store: Store, model: ModelPort, statement: string, dossier: Dossier, now: Date): Promise<LibraryTopic | null> {
  // Keep the library useful: a statement too short to describe a problem (a test entry such as "Test problem statement"),
  // or research in which no criterion could be scored, is not filed.
  if (tokenize(statement).length < 6) return null;
  if (!dossier.result.criteria.some((c) => c.status === "scored")) return null;
  const { evidence, sources } = publicEvidence(dossier);
  if (evidence.length === 0) return null;
  const canonical = await canonicalizeProblem(model, statement);
  if (!canonical) return null;
  const topics = await store.list<LibraryTopic>(LIBRARY_ORG, TOPICS);
  // A new description that shares most of its words with an existing topic is the same problem researched again: refresh that topic instead of adding a twin.
  const same = topicMatch(canonical, topics, now, 0.6, 4);
  const id = same?.topic.id ?? `top_${(await sha256Hex(canonical)).slice(0, 16)}`;
  const r = dossier.result;
  const topic: LibraryTopic = {
    id, canonical: same?.topic.canonical ?? canonical, createdAt: same?.topic.createdAt ?? now.toISOString(), refreshedAt: now.toISOString(), reuseCount: same?.topic.reuseCount ?? 0,
    outcome: { verdict: r.verdict, lowerBound: r.lowerBound, upperBound: r.upperBound, coverage: r.coverage, rubricId: r.rubricId, rubricVersion: r.rubricVersion },
    evidence, sources,
  };
  await store.put(LIBRARY_ORG, TOPICS, id, topic);
  return topic;
}