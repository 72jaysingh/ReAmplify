import { useState } from "react";
import { ARTIFACT_TYPES, type ArtifactType } from "@reamplify/core";
import type { Round } from "@reamplify/server";
import { api, describeError } from "../api";
import { go, href } from "../router";
import { Chip, Empty, Field, LoadError, Loading, Notice, PageHead, useAsync } from "../ui";
import { ARTIFACT_LABEL } from "./Competitions";

interface SubRow { id: string; team: string; createdAt: string; artifactTypes: string[]; evaluationId: string | null; recommendation: string | null; humanDecision: string | null; final: boolean }

const URL_TYPES = new Set<string>(["github_repository", "deployed_application_url", "demo_video"]);
export const REC_LABEL: Record<string, { text: string; tone: "verified" | "unknown" | "reject" }> = {
  advance: { text: "Recommend advance", tone: "verified" },
  hold_for_review: { text: "Hold for review", tone: "unknown" },
  recommend_decline: { text: "Recommend decline", tone: "reject" },
};

export function RoundPage({ id }: { id: string }) {
  const round = useAsync(() => api<Round>("GET", `/api/rounds/${id}`), [id]);
  const subs = useAsync(() => api<SubRow[]>("GET", `/api/rounds/${id}/submissions`), [id]);
  const [team, setTeam] = useState("");
  const [rows, setRows] = useState<{ type: ArtifactType; value: string }[]>([{ type: "problem_statement", value: "" }]);
  const [claims, setClaims] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const allowed = new Set<string>([...(round.data?.requiredArtifacts ?? []), ...(round.data?.permittedArtifacts ?? [])]);

  async function add() {
    setErr(null);
    try {
      await api("POST", `/api/rounds/${id}/submissions`, {
        team,
        artifacts: rows.filter((r) => r.value.trim()).map((r) => (URL_TYPES.has(r.type) ? { type: r.type, url: r.value.trim() } : { type: r.type, text: r.value })),
        claims: claims.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.length >= 3),
      });
      setTeam(""); setRows([{ type: "problem_statement", value: "" }]); setClaims("");
      subs.reload();
    } catch (e) {
      setErr(describeError(e));
    }
  }

  async function evaluate(subId: string) {
    setBusyId(subId);
    setErr(null);
    try {
      const r = await api<{ evaluation: { id: string } }>("POST", `/api/submissions/${subId}/evaluate`, {});
      go("evaluator", "evaluations", r.evaluation.id);
    } catch (e) {
      setErr(describeError(e));
      setBusyId(null);
    }
  }

  if (round.error) return <LoadError message={round.error} onRetry={round.reload} />;
  if (!round.data) return <Loading>Loading the round</Loading>;
  const r = round.data;

  return (
    <div className="wk">
      <PageHead
        back={{ href: href("evaluator", "competitions", r.competitionId), label: "Competition" }}
        title={r.roundName}
        lede={<>Stage: {r.stage}. Rubric <span className="mono">{r.rubric.id}</span> v{r.rubric.version}.</>}
      />
      <dl className="rnd-rules">
        <div>
          <dt>Requires</dt>
          <dd>{r.requiredArtifacts.length ? r.requiredArtifacts.map((a) => <Chip key={a} tone="info">{ARTIFACT_LABEL[a]}</Chip>) : <span className="muted">nothing</span>}</dd>
        </div>
        <div>
          <dt>Also read if present</dt>
          <dd>{r.permittedArtifacts.length ? r.permittedArtifacts.map((a) => <Chip key={a} tone="hypothesis">{ARTIFACT_LABEL[a]}</Chip>) : <span className="muted">nothing</span>}</dd>
        </div>
      </dl>

      <section className="wk-sec" aria-labelledby="subs-title">
        <div className="wk-sec-head"><h2 id="subs-title">Submissions</h2></div>
        {err && <Notice kind="error">{err}</Notice>}
        {subs.error && <LoadError message={subs.error} onRetry={subs.reload} />}
        {subs.loading && !subs.data && <Loading>Loading submissions</Loading>}
        {subs.data?.length === 0 && <Empty>No submissions yet. Add one below.</Empty>}
        {subs.data && subs.data.length > 0 && (
          <ul className="subs">
            {subs.data.map((s) => (
              <li key={s.id} className="sub">
                <div className="sub-main">
                  <div className="sub-team">{s.team}</div>
                  <div className="small muted">{s.artifactTypes.map((a) => ARTIFACT_LABEL[a] ?? a).join(", ")}</div>
                </div>
                <div className="sub-state">
                  {s.recommendation ? <Chip tone={REC_LABEL[s.recommendation]?.tone ?? "unknown"}>{REC_LABEL[s.recommendation]?.text ?? s.recommendation}</Chip> : <span className="muted small">Not evaluated</span>}
                  {s.final ? <Chip tone="info">Decided: {s.humanDecision}</Chip> : s.evaluationId ? <span className="small muted">Awaiting a person</span> : null}
                </div>
                <div className="row sub-act">
                  {s.evaluationId ? <a className="btn secondary small" href={href("evaluator", "evaluations", s.evaluationId)}>Open</a> : null}
                  <button className="btn small" disabled={busyId !== null} onClick={() => void evaluate(s.id)}>{busyId === s.id ? "Evaluating…" : s.evaluationId ? "Re-evaluate" : "Evaluate"}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {busyId && <p className="busy small" role="status">Reading the allowed artifacts and checking the repository. This can take up to a minute.</p>}
      </section>

      <form className="wk-panel" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <h2>Add a submission</h2>
        <Field label="Team"><input type="text" value={team} onChange={(e) => setTeam(e.target.value)} /></Field>
        {rows.map((row, i) => (
          <div key={i} className="art-card">
            <Field label="Artifact type">
              <select value={row.type} onChange={(e) => setRows((l) => l.map((x, j) => (j === i ? { ...x, type: e.target.value as ArtifactType } : x)))}>
                {ARTIFACT_TYPES.map((t) => <option key={t} value={t}>{ARTIFACT_LABEL[t]}{allowed.has(t) ? "" : " (not used in this round)"}</option>)}
              </select>
            </Field>
            {URL_TYPES.has(row.type) ? (
              <Field label="Address" hint={row.type === "github_repository" ? "A public https://github.com/owner/repo address. The code is read, never run." : row.type === "deployed_application_url" ? "Recorded only. Live testing is not built yet." : "Recorded only. Video analysis is not built yet."}>
                <input type="url" value={row.value} onChange={(e) => setRows((l) => l.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              </Field>
            ) : (
              <Field label="Text" hint="Paste the document's text.">
                <textarea value={row.value} onChange={(e) => setRows((l) => l.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              </Field>
            )}
            {!allowed.has(row.type) && <p className="small unknown-note">This round does not use this artifact type, so it will be stored and not read.</p>}
            {rows.length > 1 && <button type="button" className="linkbtn" onClick={() => setRows((l) => l.filter((_, j) => j !== i))}>Remove this artifact</button>}
          </div>
        ))}
        <p><button type="button" className="btn secondary small" onClick={() => setRows((l) => [...l, { type: "proposed_solution", value: "" }])}>Add another artifact</button></p>
        <Field label="Claimed features (optional, one per line)" hint="Each is checked against the repository when one is supplied. Static reading shows that matching code exists. It cannot show the code works.">
          <textarea value={claims} onChange={(e) => setClaims(e.target.value)} style={{ minHeight: 72 }} />
        </Field>
        <button className="btn" type="submit" disabled={!team.trim() || rows.every((r) => !r.value.trim())}>Add submission</button>
      </form>
    </div>
  );
}