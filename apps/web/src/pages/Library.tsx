import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, describeError } from "../api";
import { href } from "../router";
import { Chip, Notice, fmtDate, useAsync, type Tone } from "../ui";

interface LibraryInfo {
  topics: number; timesReused: number;
  corpus: { total: number; bySource: Record<string, number>; lastRetrievedAt?: string };
  recentTopics: { id: string; summary: string; researchedAt: string; verdict: string; evidenceCount: number; reuseCount: number }[];
}
interface Item { id: string; source: string; url: string; title: string; excerpt: string; tags: string[]; signals: { score?: number; comments?: number; views?: number }; postedAt: string; retrievedAt: string; termsNote: string }
type Sort = "best" | "newest" | "discussed";

const NAMES: Record<string, string> = { hackernews: "Hacker News", stackexchange: "Stack Exchange", github: "GitHub issues" };
const nameOf = (s: string) => NAMES[s] ?? s;
const VERDICT_TONE: Record<string, Tone> = { Qualified: "verified", Rejected: "reject", "Requires further investigation": "unknown" };
const n = (v: number) => v.toLocaleString();
const valid = (iso: string) => !Number.isNaN(new Date(iso).getTime());
const dayOf = (iso: string) => (valid(iso) ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" }) : iso);
const timeOf = (iso: string) => (valid(iso) ? new Date(iso).toLocaleTimeString(undefined, { timeStyle: "short" }) : iso);
const plural = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;
/** The server returns at most this many matches, best first. */
const SERVER_LIMIT = 20;

/** The words of the query worth marking in an excerpt. A word is marked wherever a word starts with its stem, so "invoices" also marks "invoice". */
const STOP = new Set(["the", "and", "for", "with", "that", "this", "are", "was", "you", "not", "but", "have", "has"]);
function queryWords(q: string): string[] {
  return [...new Set(q.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])].filter((w) => !STOP.has(w)).slice(0, 12);
}
const stem = (w: string) => { const s = w.replace(/(ing|ed|es|s)$/, ""); return s.length >= 3 ? s : w; };
function Highlight({ text, words }: { text: string; words: string[] }) {
  const stems = words.map((w) => stem(w).replace(/[^a-z0-9]/g, "")).filter((s) => s.length >= 3);
  if (stems.length === 0) return <>{text}</>;
  const rx = new RegExp(`\\b(?:${stems.join("|")})[a-z0-9]*`, "gi");
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(rx)) {
    const i = m.index ?? 0;
    if (i > last) parts.push(text.slice(last, i));
    parts.push(<mark key={i}>{m[0]}</mark>);
    last = i + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

/** What the shared library holds, and a search over the collected public posts. Nothing here is a person's own text. */
export function LibraryPage() {
  const info = useAsync(() => api<LibraryInfo>("GET", "/api/library"), []);
  const [q, setQ] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [source, setSource] = useState("all");
  const [sort, setSort] = useState<Sort>("best");
  const request = useRef(0);
  const headRef = useRef<HTMLHeadingElement>(null);

  async function search(term: string) {
    const text = term.trim();
    if (text.length < 3) return;
    const mine = ++request.current;
    setLoading(true);
    setErr(null);
    try {
      const res = await api<{ items: Item[] }>("GET", `/api/library/search?q=${encodeURIComponent(text)}`);
      if (mine !== request.current) return;
      setItems(res.items);
      setSubmitted(text);
      setSource("all");
      setSort("best");
    } catch (e) {
      if (mine !== request.current) return;
      setErr(describeError(e));
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }
  function clear() {
    request.current++;
    setItems(null);
    setSubmitted("");
    setQ("");
    setErr(null);
    setLoading(false);
  }
  // When results arrive, move focus to their heading, so a keyboard or screen reader user lands on them.
  useEffect(() => {
    if (items) headRef.current?.focus();
  }, [items]);

  const d = info.data;
  const words = useMemo(() => queryWords(submitted), [submitted]);
  const perSource = useMemo(() => {
    const m: Record<string, number> = {};
    for (const i of items ?? []) m[i.source] = (m[i.source] ?? 0) + 1;
    return m;
  }, [items]);
  const shown = useMemo(() => {
    let list = (items ?? []).filter((i) => source === "all" || i.source === source);
    if (sort === "newest") list = [...list].sort((a, b) => b.postedAt.localeCompare(a.postedAt));
    if (sort === "discussed") list = [...list].sort((a, b) => (b.signals.comments ?? -1) - (a.signals.comments ?? -1));
    return list;
  }, [items, source, sort]);
  const total = d?.corpus.total ?? null;
  const canSearch = q.trim().length >= 3 && !loading;

  return (
    <div className="lib">
      <header className="lib-top">
        <h1>Shared library</h1>
        <p className="lede">Public posts and earlier research, kept so the same work is not paid for twice.</p>
      </header>

      <form className="lib-search" role="search" onSubmit={(e) => { e.preventDefault(); void search(q); }}>
        <label htmlFor="lib-q">Search the collected posts</label>
        <div className="lib-search-row">
          <input id="lib-q" type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="for example: invoices chasing late" autoComplete="off" />
          <button className="btn" type="submit" disabled={!canSearch}>{loading ? "Searching…" : "Search"}</button>
        </div>
        <p className="small muted">
          {total === 0
            ? "No posts have been collected yet, so a search finds nothing for now. "
            : "At least three letters. "}
          Each result links to the original post, which is where its author and licence are shown.
        </p>
      </form>

      {err && (
        <Notice kind="error">
          The search did not finish: {err} <button type="button" className="linkbtn" onClick={() => void search(q)}>Try again</button>
        </Notice>
      )}

      {loading && !items && <p role="status" className="muted lib-status"><span className="dots" aria-hidden="true"><i /><i /><i /></span> Searching the collected posts…</p>}

      {items ? (
        /* ---------------- After a search ---------------- */
        <section aria-labelledby="lib-results" className="lib-results">
          <div className="lib-results-head">
            <div>
              <h2 id="lib-results" tabIndex={-1} ref={headRef}>
                {items.length === 0 ? "No collected post matches" : `${plural(items.length, "post matches", "posts match")}`} <span className="lib-q">“{submitted}”</span>
              </h2>
              <p className="small muted" role="status" aria-live="polite">
                {items.length === 0
                  ? total !== null ? `Searched ${plural(total, "collected post", "collected posts")}.` : ""
                  : items.length >= SERVER_LIMIT
                    ? `Showing the ${SERVER_LIMIT} best matches. There may be more, so narrow the words to see others.`
                    : `Best matches first${total !== null ? `, from ${plural(total, "collected post", "collected posts")}` : ""}.`}
                {loading ? " Updating…" : ""}
              </p>
            </div>
            <button type="button" className="btn small secondary" onClick={clear}>Clear search</button>
          </div>

          {items.length === 0 ? (
            <div className="lib-none">
              <h3>Nothing to show for those words</h3>
              <ul>
                <li>Use the two or three words that matter most, not a whole sentence. A post must share several of your words to match.</li>
                <li>Try another way of saying it, such as <em>invoice</em> and <em>payment</em> for one idea.</li>
                {total === 0 && <li>The library has no collected posts yet. <a href={href("innovator", "problems")}>Investigate a problem</a> to add the public evidence it finds.</li>}
              </ul>
            </div>
          ) : (
            <div className="lib-layout">
              <aside className="lib-side" aria-label="Filter and sort the results">
                <div className="lib-group">
                  <h3 id="lib-src">Source</h3>
                  <div className="lib-filter" role="group" aria-labelledby="lib-src">
                    <button type="button" aria-pressed={source === "all"} onClick={() => setSource("all")}>All <b>{items.length}</b></button>
                    {Object.entries(perSource).map(([s, c]) => (
                      <button key={s} type="button" aria-pressed={source === s} onClick={() => setSource(s)}>{nameOf(s)} <b>{c}</b></button>
                    ))}
                  </div>
                </div>
                <div className="lib-group">
                  <h3 id="lib-ord">Order</h3>
                  <select aria-labelledby="lib-ord" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                    <option value="best">Best match</option>
                    <option value="newest">Newest posted</option>
                    <option value="discussed">Most comments</option>
                  </select>
                  {sort === "discussed" && <p className="small muted">Posts without a comment count come last. A missing count is not treated as zero.</p>}
                </div>
              </aside>

              <ol className="lib-list">
                {shown.map((i) => {
                  const sig = [
                    i.signals.score !== undefined ? `score ${n(i.signals.score)}` : null,
                    i.signals.comments !== undefined ? plural(i.signals.comments, "comment", "comments") : null,
                    i.signals.views !== undefined ? `${n(i.signals.views)} views` : null,
                  ].filter((x): x is string => x !== null);
                  return (
                    <li key={i.id} className="lib-item">
                      <div className="lib-meta">
                        <Chip tone="info">{nameOf(i.source)}</Chip>
                        <span>posted {fmtDate(i.postedAt)}</span>
                      </div>
                      <h3 className="lib-title">
                        <a href={i.url} target="_blank" rel="noreferrer noopener">{i.title}<span className="sr-only"> (opens the original post in a new tab)</span></a>
                      </h3>
                      <p className="lib-excerpt"><Highlight text={i.excerpt} words={words} /></p>
                      <div className="lib-foot">
                        {sig.map((s, k) => <span key={k} className="lib-sig">{s}</span>)}
                        {i.tags.map((t) => <span key={t} className="lib-tag">{t}</span>)}
                        <span className="lib-retrieved">retrieved {fmtDate(i.retrievedAt)}</span>
                      </div>
                      <details className="lib-terms"><summary>Terms noted for this source</summary><p className="small muted">{i.termsNote}</p></details>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </section>
      ) : (
        /* ---------------- Before a search ---------------- */
        <>
          {info.error && (
            <Notice kind="error">
              The library overview could not be loaded: {info.error} <button type="button" className="linkbtn" onClick={info.reload}>Try again</button>
            </Notice>
          )}
          {info.loading && !d && <p role="status" className="muted lib-status"><span className="dots" aria-hidden="true"><i /><i /><i /></span> Loading what the library holds…</p>}

          {d && (
            <>
              <section aria-labelledby="lib-now" className="lib-sec">
                <h2 id="lib-now">What it holds today</h2>
                <div className="lib-stats">
                  <div className="lib-stat lib-stat-wide">
                    <div className="lib-stat-label">Collected public posts</div>
                    <div className="lib-big">{n(d.corpus.total)}</div>
                    {d.corpus.total > 0 ? (
                      <>
                        <div className="lib-bar" role="img" aria-label={`Collected posts by source: ${Object.entries(d.corpus.bySource).map(([s, c]) => `${nameOf(s)} ${c}`).join(", ")}.`}>
                          {Object.entries(d.corpus.bySource).map(([s, c]) => <span key={s} className={`seg src-${s}`} style={{ flexGrow: c }} />)}
                        </div>
                        <ul className="lib-legend">
                          {Object.entries(d.corpus.bySource).map(([s, c]) => <li key={s}><span className={`dot src-${s}`} aria-hidden="true" />{nameOf(s)} <b>{n(c)}</b></li>)}
                        </ul>
                      </>
                    ) : (
                      <p className="small muted">Nothing has been collected on this server yet.</p>
                    )}
                  </div>
                  <div className="lib-stat">
                    <div className="lib-stat-label">Earlier research</div>
                    <div className="lib-big">{n(d.topics)}</div>
                    <p className="small muted">{d.topics === 0 ? "No investigation has been filed here yet." : `${plural(d.topics, "topic", "topics")}, reused ${plural(d.timesReused, "time", "times")}.`}</p>
                  </div>
                  <div className="lib-stat">
                    <div className="lib-stat-label">Latest collection</div>
                    <div className="lib-date">{d.corpus.lastRetrievedAt ? dayOf(d.corpus.lastRetrievedAt) : "Not yet"}</div>
                    <p className="small muted">{d.corpus.lastRetrievedAt ? `The newest post was retrieved at ${timeOf(d.corpus.lastRetrievedAt)}.` : "No post has been retrieved."}</p>
                  </div>
                </div>

                {d.corpus.total === 0 && d.topics === 0 && (
                  <div className="lib-empty">
                    <h3>The library is empty for now</h3>
                    <p>It fills in two ways. Investigating a problem files the public evidence it finds under a neutral one-sentence description, and a collector adds public posts from Hacker News, Stack Exchange and GitHub when it is switched on.</p>
                    <a className="btn" href={href("innovator", "problems")}>Investigate a problem</a>
                  </div>
                )}
              </section>

              {d.topics > 0 && (
                <section aria-labelledby="lib-topics" className="lib-sec">
                  <h2 id="lib-topics">Earlier research</h2>
                  <p className="small muted">Newest first. A later investigation of a similar problem is offered this evidence instead of searching again.</p>
                  <ul className="lib-topics">
                    {d.recentTopics.map((t) => (
                      <li key={t.id}>
                        <div className="lib-topic-main">
                          <div className="lib-topic-title">{t.summary}</div>
                          <div className="lib-topic-meta">
                            <Chip tone={VERDICT_TONE[t.verdict] ?? "unknown"}>{t.verdict}</Chip>
                            <span>{plural(t.evidenceCount, "public evidence item", "public evidence items")}</span>
                            <span>reused {plural(t.reuseCount, "time", "times")}</span>
                            <span>researched {fmtDate(t.researchedAt)}</span>
                          </div>
                        </div>
                        <button type="button" className="btn small secondary" onClick={() => { setQ(t.summary); void search(t.summary); }}>Find posts</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section aria-labelledby="lib-kept" className="lib-sec">
                <h2 id="lib-kept">What is kept, and what never is</h2>
                <div className="lib-kept">
                  <div>
                    <h3>Kept</h3>
                    <ul>
                      <li>Short excerpts of public posts, each with a link to the original.</li>
                      <li>The public evidence found while researching earlier problems, filed under a neutral one-sentence description.</li>
                      <li>For every item: where it came from, when it was retrieved, and the terms noted for that source.</li>
                    </ul>
                  </div>
                  <div className="lib-never">
                    <h3>Never kept</h3>
                    <ul>
                      <li>Names of the people who wrote the posts.</li>
                      <li>Contact details.</li>
                      <li>Anyone's own problem text.</li>
                    </ul>
                  </div>
                </div>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
