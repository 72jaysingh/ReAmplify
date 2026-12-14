import { useState } from "react";
import type { ProblemRecord, Rubric } from "@reamplify/core";
import { api, describeError } from "../api";
import { go, href } from "../router";
import { Chip, Empty, Field, Notice, fmtDate, useAsync } from "../ui";
import { DossierView } from "../Dossier";
import { loadPreferences, savePreference } from "../consentStore";
import { Composer } from "./Composer";
import type { Dossier } from "@reamplify/agents";

const excerpt = (s: string, n = 200) => (s.length > n ? s.slice(0, n).trimEnd() + "…" : s);

export function ProblemsPage() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [version, setVersion] = useState(0);
  const list = useAsync(() => api<ProblemRecord[]>("GET", `/api/problems?${new URLSearchParams({ ...(q ? { q } : {}), ...(kind ? { kind } : {}) })}`), [q, kind, version]);

  return (
    <div>
      <h1>Problems</h1>
      <p className="lede">Bring in problem statements from anywhere, then open one to investigate it against your rubric.</p>

      <section className="card" aria-labelledby="add-title">
        <h2 id="add-title">Add problems</h2>
        <Composer onDone={() => setVersion((v) => v + 1)} />
      </section>

      <div className="card">
        <div className="grid2">
          <Field label="Search"><input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Words in the problem text" /></Field>
          <Field label="Show">
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All</option><option value="documented_observation">Documented (from a source)</option><option value="hypothesis">Hypotheses (your ideas)</option>
            </select>
          </Field>
        </div>
        {list.error && <Notice kind="error">{list.error}</Notice>}
        {list.loading && !list.data ? <p className="busy">Loading…</p> : null}
        {list.data && list.data.length === 0 && <Empty>Nothing here yet. Type, paste or choose a file above.</Empty>}
        <ul className="list">
          {list.data?.map((p) => (
            <li key={p.id}>
              <a className="item" href={href("innovator", "problems", p.id)}>
                <div className="row" style={{ marginBottom: 4 }}>
                  {p.kind === "documented_observation" ? <Chip tone="verified">Documented</Chip> : <Chip tone="hypothesis">Hypothesis</Chip>}
                  {p.duplicateGroupId ? <Chip tone="unknown">Near-duplicate group</Chip> : null}
                  <span className="small muted">{p.provenance[0]?.sourceName} · {p.provenance[0]?.accessMethod}</span>
                </div>
                <div className="title">{excerpt(p.title ?? p.statement)}</div>
                {p.title ? <div className="small muted">{excerpt(p.statement, 160)}</div> : null}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

interface ProblemDetailData {
  problem: ProblemRecord;
  dossiers: { id: string; generatedAt: string; verdict: string; lowerBound: number; upperBound: number; coverage: number; rubricId: string; rubricVersion: number }[];
}

export function ProblemDetailPage({ id }: { id: string }) {
  const data = useAsync(() => api<ProblemDetailData>("GET", `/api/problems/${id}`), [id]);
  const rubrics = useAsync(() => api<Rubric[]>("GET", "/api/rubrics"), []);
  const [rubricId, setRubricId] = useState(() => loadPreferences().rubricId ?? "");
  const [urls, setUrls] = useState("");
  const [webSearch, setWebSearch] = useState(false);
  const similar = useAsync(() => api<{ match: null | { topicId: string; summary: string; researchedAt: string; similarity: number; evidenceCount: number; outcome: { verdict: string; lowerBound: number; upperBound: number }; reuseCount: number } }>("GET", `/api/problems/${id}/similar`), [id]);
  const health = useAsync(() => api<{ webSearch: string }>("GET", "/api/health"), []);
  const searchAvailable = !!health.data && health.data.webSearch !== "not_configured";
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function investigate(reuseTopicId?: string) {
    setBusy(true);
    setErr(null);
    const chosenRubric = rubricId || rubrics.data?.[0]?.id;
    if (chosenRubric) savePreference({ rubricId: chosenRubric }); // stored only if the person allowed preferences
    try {
      const d = await api<Dossier & { id: string }>("POST", `/api/problems/${id}/investigate`, {
        ...(rubricId || rubrics.data?.[0] ? { rubricId: rubricId || rubrics.data?.[0]?.id } : {}),
        urls: urls.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
        webSearch: webSearch && searchAvailable,
        ...(reuseTopicId ? { reuseTopicId } : {}),
      });
      go("innovator", "dossier", d.id);
    } catch (e) {
      setErr(describeError(e));
      setBusy(false);
    }
  }

  if (data.error) return <Notice kind="error">{data.error}</Notice>;
  if (!data.data) return <p className="busy">Loading…</p>;
  const { problem, dossiers } = data.data;
  const p0 = problem.provenance[0];

  return (
    <div>
      <p><a href={href("innovator", "problems")}>← All problems</a></p>
      <div className="row" style={{ marginBottom: 8 }}>
        {problem.kind === "documented_observation" ? <Chip tone="verified">Documented</Chip> : <Chip tone="hypothesis">Hypothesis</Chip>}
        {problem.duplicateGroupId ? <Chip tone="unknown">Near-duplicate group {problem.duplicateGroupId.slice(4)}</Chip> : null}
      </div>
      <h1 style={{ overflowWrap: "anywhere" }}>{problem.title ?? excerpt(problem.statement, 120)}</h1>
      <div className="card">
        <p className="pre">{problem.statement}</p>
        <p className="small muted">
          {p0?.sourceUrl ? <a href={p0.sourceUrl} target="_blank" rel="noreferrer noopener">{p0.sourceName}</a> : p0?.sourceName} · {p0?.accessMethod} · retrieved {p0 ? fmtDate(p0.retrievedAt) : ""} · terms: {p0?.licenseNote}
        </p>
      </div>

      {similar.data?.match && (
        <section className="card reuse" aria-labelledby="reuse-title">
          <h2 id="reuse-title">Similar research already exists</h2>
          <p>{similar.data.match.summary}</p>
          <p className="small muted">Researched {fmtDate(similar.data.match.researchedAt)}. {similar.data.match.evidenceCount} public evidence item(s). It ended as “{similar.data.match.outcome.verdict}”. Word overlap with your problem: {Math.round(similar.data.match.similarity * 100)}%, which can match different problems that share words. Read it before you rely on it.</p>
          <button className="btn secondary" type="button" disabled={busy} onClick={() => void investigate(similar.data?.match?.topicId)}>Use this research (fewer model calls, nothing is searched)</button>
          <p className="small muted">Or run a fresh investigation below.</p>
        </section>
      )}
      <form className="card" onSubmit={(e) => { e.preventDefault(); void investigate(); }}>
        <h2>Investigate</h2>
        <p className="small muted">Four agents (research, market, technical, skeptic) read your imported sources and any pages you add, and cite what they find. The ruling is then computed by the rubric engine, not by a model. Takes roughly 10 to 30 seconds.</p>
        {problem.kind === "hypothesis" && <Notice kind="warn">This is your own idea, so it cannot support itself. Only other documented records and pages count as evidence for it.</Notice>}
        <div className="grid2">
          <Field label="Rubric">
            <select value={rubricId} onChange={(e) => setRubricId(e.target.value)}>
              {rubrics.data?.map((r) => <option key={r.id} value={r.id}>{r.name} (v{r.version})</option>)}
            </select>
          </Field>
          <Field label="Extra pages to read (optional, one address per line, up to 5)" hint="Public pages only. robots.txt is respected and no JavaScript is run.">
            <textarea value={urls} onChange={(e) => setUrls(e.target.value)} style={{ minHeight: 64 }} />
          </Field>
        </div>
        <label className="check">
          <input type="checkbox" checked={webSearch && searchAvailable} disabled={!searchAvailable} onChange={(e) => setWebSearch(e.target.checked)} />
          Also search the web for sources
        </label>
        <p className="small muted" style={{ marginTop: 0 }}>
          {searchAvailable
            ? `Sends the problem text to the search provider (${health.data?.webSearch}) and reads the public pages it returns, respecting robots.txt. Off by default because it leaves this computer.`
            : "Web search is not configured on this server."}
        </p>
        <button className="btn" type="submit" disabled={busy}>{busy ? "Investigating…" : "Investigate this problem"}</button>
        {busy && <p className="busy small" role="status">Agents are reading the sources. Please wait.</p>}
        {err && <Notice kind="error">{err}</Notice>}
      </form>

      <div className="card">
        <h2>Past investigations</h2>
        {dossiers.length === 0 ? <Empty>None yet.</Empty> : (
          <ul className="list">
            {dossiers.map((d) => (
              <li key={d.id}>
                <a className="item" href={href("innovator", "dossier", d.id)}>
                  <div className="row">
                    <Chip tone={d.verdict === "Qualified" ? "verified" : d.verdict === "Rejected" ? "reject" : "unknown"}>{d.verdict}</Chip>
                    <span className="title">{d.lowerBound.toFixed(0)} to {d.upperBound.toFixed(0)} points</span>
                    <span className="small muted">coverage {Math.round(d.coverage * 100)}% · {d.rubricId} v{d.rubricVersion} · {fmtDate(d.generatedAt)}</span>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function DossierPage({ id }: { id: string }) {
  const d = useAsync(() => api<Dossier & { id: string }>("GET", `/api/dossiers/${id}`), [id]);
  if (d.error) return <Notice kind="error">{d.error}</Notice>;
  if (!d.data) return <p className="busy">Loading…</p>;
  return (
    <div>
      <p><a href={href("innovator", "problems", d.data.problem.id)}>← Back to the problem</a></p>
      <h1 style={{ overflowWrap: "anywhere" }}>Dossier</h1>
      <p className="lede">{excerpt(d.data.problem.statement, 240)}</p>
      <DossierView dossier={d.data} />
    </div>
  );
}
