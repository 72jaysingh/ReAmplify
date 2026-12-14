import { useState } from "react";
import { api, describeError } from "../api";
import { Chip, Empty, Field, Notice, fmtDate, useAsync } from "../ui";
interface LibraryInfo {
  topics: number; timesReused: number;
  corpus: { total: number; bySource: Record<string, number>; lastRetrievedAt?: string };
  recentTopics: { id: string; summary: string; researchedAt: string; verdict: string; evidenceCount: number; reuseCount: number }[];
}
interface Item { id: string; source: string; url: string; title: string; excerpt: string; tags: string[]; signals: { score?: number; comments?: number; views?: number }; postedAt: string; retrievedAt: string; termsNote: string }
const NAMES: Record<string, string> = { hackernews: "Hacker News", stackexchange: "Stack Exchange", github: "GitHub issues" };
/** What the shared library holds, and a search over the collected public posts. Nothing here is a person's own text. */
export function LibraryPage() {
  const info = useAsync(() => api<LibraryInfo>("GET", "/api/library"), []);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function search() {
    setErr(null);
    try {
      setItems((await api<{ items: Item[] }>("GET", `/api/library/search?q=${encodeURIComponent(q)}`)).items);
    } catch (e) {
      setErr(describeError(e));
    }
  }
  const d = info.data;
  return (
    <div>
      <h1>Shared library</h1>
      <p className="lede">Two things are kept here so the same work is not paid for twice: public posts collected from Hacker News, Stack Exchange and GitHub, and the public evidence found while researching earlier problems. No names, contact details or anyone's own problem text are kept.</p>
      {info.error && <Notice kind="error">{info.error}</Notice>}
      {d && (
        <section className="card" aria-labelledby="lib-now">
          <h2 id="lib-now">What it holds today</h2>
          <ul>
            <li><strong>{d.corpus.total}</strong> collected public post(s){Object.keys(d.corpus.bySource).length ? `: ${Object.entries(d.corpus.bySource).map(([s, n]) => `${NAMES[s] ?? s} ${n}`).join(", ")}` : ""}.{d.corpus.lastRetrievedAt ? ` Latest collected ${fmtDate(d.corpus.lastRetrievedAt)}.` : ""}</li>
            <li><strong>{d.topics}</strong> earlier research topic(s), reused <strong>{d.timesReused}</strong> time(s).</li>
          </ul>
          {d.recentTopics.length > 0 && (
            <details>
              <summary>Recent research topics</summary>
              <ul className="list">{d.recentTopics.map((t) => <li key={t.id} className="item"><div className="title">{t.summary}</div><div className="small muted">{t.verdict} · {t.evidenceCount} public evidence item(s) · researched {fmtDate(t.researchedAt)}</div></li>)}</ul>
            </details>
          )}
        </section>
      )}
      <section className="card" aria-labelledby="lib-search">
        <h2 id="lib-search">Search the collected posts</h2>
        <form onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <Field label="Words to look for" hint="At least three letters. Each result links to the original post, which is where its author and licence are shown.">
            <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="for example: invoices chasing late" />
          </Field>
          <button className="btn" type="submit" disabled={q.trim().length < 3}>Search</button>
        </form>
        {err && <Notice kind="error">{err}</Notice>}
        {items && items.length === 0 && <Empty>Nothing collected matches those words yet.</Empty>}
        <ul className="list">
          {items?.map((i) => (
            <li key={i.id} className="item">
              <div className="row"><Chip tone="info">{NAMES[i.source] ?? i.source}</Chip><span className="small muted">posted {fmtDate(i.postedAt)} · retrieved {fmtDate(i.retrievedAt)}</span></div>
              <div className="title"><a href={i.url} target="_blank" rel="noreferrer noopener">{i.title}</a></div>
              <div className="small">{i.excerpt}</div>
              <details><summary className="small">Terms noted for this source</summary><p className="small muted">{i.termsNote}</p></details>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}