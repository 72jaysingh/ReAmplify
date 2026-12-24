import { useState } from "react";
import type { ProblemRecord, Rubric } from "@reamplify/core";
import { api, describeError } from "../api";
import { go, href } from "../router";
import { Chip, Empty, Field, LoadError, Loading, Notice, PageHead, fmtDate, useAsync } from "../ui";
import { DossierView } from "../Dossier";
import { loadPreferences, savePreference } from "../consentStore";
import { Composer } from "./Composer";
import type { Dossier } from "@reamplify/agents";

const excerpt = (s: string, n = 200) => (s.length > n ? s.slice(0, n).trimEnd() + "…" : s);
const KIND_FILTERS = [
  { value: "", label: "All" },
  { value: "documented_observation", label: "Documented" },
  { value: "hypothesis", label: "Hypotheses" },
];
const AGENTS = ["Research", "Market", "Technical", "Skeptic"];

export function ProblemsPage() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [version, setVersion] = useState(0);
  const list = useAsync(() => api<ProblemRecord[]>("GET", `/api/problems?${new URLSearchParams({ ...(q ? { q } : {}), ...(kind ? { kind } : {}) })}`), [q, kind, version]);
  const filtered = q !== "" || kind !== "";

  return (
    <div className="wk">
      <PageHead title="Problems" lede="Bring in problem statements from anywhere, then open one to investigate it against your rubric." />

      <section className="wk-panel intake lit" aria-labelledby="add-title">
        <h2 id="add-title">Add problems</h2>
        <Composer onDone={() => setVersion((v) => v + 1)} />
      </section>

      <section className="wk-sec" aria-labelledby="list-title">
        <div className="wk-sec-head">
          <h2 id="list-title">Your problems</h2>
          {list.data ? <span className="small muted" aria-live="polite">{list.data.length} {filtered ? "match" + (list.data.length === 1 ? "" : "es") : list.data.length === 1 ? "problem" : "problems"}</span> : null}
        </div>
        <div className="wk-tools">
          <Field label="Search"><input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Words in the problem text" /></Field>
          <div className="lib-group">
            <h3 id="show-label">Show</h3>
            <div className="lib-filter" role="group" aria-labelledby="show-label">
              {KIND_FILTERS.map((f) => <button key={f.value} type="button" aria-pressed={kind === f.value} onClick={() => setKind(f.value)}>{f.label}</button>)}
            </div>
          </div>
        </div>
        {list.error && <LoadError message={list.error} onRetry={list.reload} />}
        {list.loading && !list.data ? <Loading>Loading your problems</Loading> : null}
        {list.data && list.data.length === 0 && (
          <Empty>{filtered ? "No problem matches. Clear the search or choose All." : "Nothing here yet. Type, paste or choose a file above."}</Empty>
        )}
        <ul className="list wk-rows">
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
      </section>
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

  if (data.error) return <LoadError message={data.error} onRetry={data.reload} />;
  if (!data.data) return <Loading>Loading the problem</Loading>;
  const { problem, dossiers } = data.data;
  const p0 = problem.provenance[0];

  return (
    <div className="wk">
      <PageHead
        back={{ href: href("innovator", "problems"), label: "All problems" }}
        tags={<>
          {problem.kind === "documented_observation" ? <Chip tone="verified">Documented</Chip> : <Chip tone="hypothesis">Hypothesis</Chip>}
          {problem.duplicateGroupId ? <Chip tone="unknown">Near-duplicate group {problem.duplicateGroupId.slice(4)}</Chip> : null}
        </>}
        title={<span style={{ overflowWrap: "anywhere" }}>{problem.title ?? "Problem"}</span>}
      />

      <div className="wk-split pd">
          <section className="wk-panel wk-statement" aria-label="The problem as recorded">
            <p className="statement pre">{problem.statement}</p>
            <dl className="pd-prov">
              <div><dt>Source</dt><dd>{p0?.sourceUrl ? <a href={p0.sourceUrl} target="_blank" rel="noreferrer noopener">{p0.sourceName}</a> : p0?.sourceName}</dd></div>
              <div><dt>Access method</dt><dd>{p0?.accessMethod}</dd></div>
              <div><dt>Retrieved</dt><dd>{p0 ? fmtDate(p0.retrievedAt) : ""}</dd></div>
              <div><dt>Terms</dt><dd>{p0?.licenseNote}</dd></div>
            </dl>
          </section>

          <section className="wk-sec wk-past" aria-labelledby="past-title">
            <div className="wk-sec-head"><h2 id="past-title">Past investigations</h2></div>
            {dossiers.length === 0 ? <Empty>None yet. Press “Investigate this problem” to run the first one.</Empty> : (
              <ul className="list wk-rows">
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
          </section>

        <aside className="wk-side" aria-label="Investigate this problem">
          {similar.data?.match && (
            <section className="wk-panel reuse" aria-labelledby="reuse-title">
              <h2 id="reuse-title">Similar research already exists</h2>
              <p>{similar.data.match.summary}</p>
              <p className="small muted">Researched {fmtDate(similar.data.match.researchedAt)}. {similar.data.match.evidenceCount} public evidence item(s). It ended as “{similar.data.match.outcome.verdict}”. Word overlap with your problem: {Math.round(similar.data.match.similarity * 100)}%, which can match different problems that share words. Read it before you rely on it.</p>
              <button className="btn secondary" type="button" disabled={busy} onClick={() => void investigate(similar.data?.match?.topicId)}>Use this research (fewer model calls, nothing is searched)</button>
              <p className="small muted" style={{ marginTop: 12 }}>Or run a fresh investigation below.</p>
            </section>
          )}
          <form className="wk-panel inv lit" onSubmit={(e) => { e.preventDefault(); void investigate(); }}>
            <h2>Investigate</h2>
            <p className="small muted">Four agents (research, market, technical, skeptic) read your imported sources and any pages you add, and cite what they find. The ruling is then computed by the rubric engine, not by a model. Takes roughly 10 to 30 seconds.</p>
            {problem.kind === "hypothesis" && <Notice kind="warn">This is your own idea, so it cannot support itself. Only other documented records and pages count as evidence for it.</Notice>}
            <Field label="Rubric">
              <select value={rubricId} onChange={(e) => setRubricId(e.target.value)}>
                {rubrics.data?.map((r) => <option key={r.id} value={r.id}>{r.name} (v{r.version})</option>)}
              </select>
            </Field>
            <Field label="Extra pages to read (optional, one address per line, up to 5)" hint="Public pages only. robots.txt is respected and no JavaScript is run.">
              <textarea value={urls} onChange={(e) => setUrls(e.target.value)} style={{ minHeight: 64 }} />
            </Field>
            <label className="check">
              <input type="checkbox" checked={webSearch && searchAvailable} disabled={!searchAvailable} onChange={(e) => setWebSearch(e.target.checked)} />
              Also search the web for sources
            </label>
            <p className="small muted" style={{ marginTop: 0 }}>
              {searchAvailable
                ? `Sends the problem text to the search provider (${health.data?.webSearch}) and reads the public pages it returns, respecting robots.txt. Off by default because it leaves this computer.`
                : "Web search is not configured on this server."}
            </p>
            <button className="btn lg" type="submit" disabled={busy}>{busy ? "Investigating…" : "Investigate this problem"}</button>
            {busy && (
              <div className="working" role="status">
                <p className="small">Agents are reading the sources. Please wait.</p>
                <ul className="wk-agents" aria-label="Agents at work">
                  {AGENTS.map((a) => <li key={a}><span className="dots" aria-hidden="true"><i /><i /><i /></span>{a}</li>)}
                </ul>
              </div>
            )}
            {err && <Notice kind="error">{err}</Notice>}
          </form>
        </aside>
      </div>
    </div>
  );
}

export function DossierPage({ id }: { id: string }) {
  const d = useAsync(() => api<Dossier & { id: string }>("GET", `/api/dossiers/${id}`), [id]);
  if (d.error) return <LoadError message={d.error} onRetry={d.reload} />;
  if (!d.data) return <Loading>Loading the dossier</Loading>;
  return (
    <div className="wk">
      <PageHead
        back={{ href: href("innovator", "problems", d.data.problem.id), label: "Back to the problem" }}
        tags={<>
          <Chip tone="info">Dossier</Chip>
          <span className="small muted">{fmtDate(d.data.generatedAt)} · rubric {d.data.result.rubricId} v{d.data.result.rubricVersion}</span>
        </>}
        title={<span className="dos-title">{excerpt(d.data.problem.statement, 180)}</span>}
        actions={<a className="btn secondary small" href={href("innovator", "problems", d.data.problem.id)}>Investigate again with another rubric</a>}
      />
      <DossierView dossier={d.data} rail />
    </div>
  );
}
