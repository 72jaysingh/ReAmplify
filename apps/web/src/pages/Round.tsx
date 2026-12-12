import { useState } from "react";
import { ARTIFACT_TYPES, type ArtifactType } from "@reamplify/core";
import type { Round } from "@reamplify/server";
import { api, describeError } from "../api";
import { go, href } from "../router";
import { Chip, Empty, Field, Notice, useAsync } from "../ui";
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

  if (round.error) return <Notice kind="error">{round.error}</Notice>;
  if (!round.data) return <p className="busy">Loading…</p>;
  const r = round.data;

  return (
    <div>
      <p><a href={href("evaluator", "competitions", r.competitionId)}>← Competition</a></p>
      <h1>{r.roundName}</h1>
      <p className="lede">Stage: {r.stage}. Rubric <span className="mono">{r.rubric.id}</span> v{r.rubric.version}. Requires: {r.requiredArtifacts.map((a) => ARTIFACT_LABEL[a]).join(", ") || "nothing"}. Also read if present: {r.permittedArtifacts.map((a) => ARTIFACT_LABEL[a]).join(", ") || "nothing"}.</p>

      <div className="card">
        <h2>Submissions</h2>
        {err && <Notice kind="error">{err}</Notice>}
        {subs.data?.length === 0 && <Empty>No submissions yet. Add one below.</Empty>}
        {subs.data && subs.data.length > 0 && (
          <table>
            <thead><tr><th>Team</th><th>Artifacts</th><th>Recommendation</th><th>Decision</th><th></th></tr></thead>
            <tbody>
              {subs.data.map((s) => (
                <tr key={s.id}>
                  <td data-label="Team"><strong>{s.team}</strong></td>
                  <td data-label="Artifacts" className="small">{s.artifactTypes.map((a) => ARTIFACT_LABEL[a] ?? a).join(", ")}</td>
                  <td data-label="Recommendation">{s.recommendation ? <Chip tone={REC_LABEL[s.recommendation]?.tone ?? "unknown"}>{REC_LABEL[s.recommendation]?.text ?? s.recommendation}</Chip> : <span className="muted small">Not evaluated</span>}</td>
                  <td data-label="Decision">{s.final ? <Chip tone="info">Decided: {s.humanDecision}</Chip> : s.evaluationId ? <span className="small muted">Awaiting a person</span> : null}</td>
                  <td>
                    <div className="row">
                      {s.evaluationId ? <a className="btn secondary small" href={href("evaluator", "evaluations", s.evaluationId)}>Open</a> : null}
                      <button className="btn small" disabled={busyId !== null} onClick={() => void evaluate(s.id)}>{busyId === s.id ? "Evaluating…" : s.evaluationId ? "Re-evaluate" : "Evaluate"}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {busyId && <p className="busy small" role="status">Reading the allowed artifacts and checking the repository. This can take up to a minute.</p>}
      </div>

      <form className="card" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <h2>Add a submission</h2>
        <Field label="Team"><input type="text" value={team} onChange={(e) => setTeam(e.target.value)} /></Field>
        {rows.map((row, i) => (
          <div key={i} className="card" style={{ background: "var(--paper)" }}>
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
