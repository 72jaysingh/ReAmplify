import { useState } from "react";
import type { DecisionRecord } from "@reamplify/core";
import type { Evaluation } from "@reamplify/server";
import { api, describeError } from "../api";
import { href } from "../router";
import { AiNotice, Chip, Field, LoadError, Level, Loading, Notice, PageHead, StatusChip, fmtDate, useAsync } from "../ui";
import { UiPage } from "../UiPage";
import { ARTIFACT_LABEL } from "./Competitions";
import { REC_LABEL } from "./Round";

const REPO_STATUS: Record<string, string> = { read: "read (files only, nothing was run)", not_found_or_private: "not found, or private", unreachable: "could not be reached", too_large: "too large to read", unsupported_url: "address not supported", failed: "could not be read" };
interface Payload { evaluation: Evaluation; decision: DecisionRecord | null }

const OUTCOME: Record<string, string> = {
  required_present: "Required, present", required_satisfied_by_substitute: "Required, satisfied by a substitute", required_missing: "Required, not found",
  permitted_present: "Allowed, present", permitted_absent: "Allowed, not supplied (no effect)", not_applicable_absent: "Not in this round",
  ignored_not_permitted: "Supplied but not allowed: not read",
};

export function EvaluationPage({ id }: { id: string }) {
  const q = useAsync(() => api<Payload>("GET", `/api/evaluations/${id}`), [id]);
  const [by, setBy] = useState("");
  const [decision, setDecision] = useState<"advance" | "hold" | "decline">("hold");
  const [reason, setReason] = useState("");
  const [grounds, setGrounds] = useState("");
  const [appealer, setAppealer] = useState("");
  const [err, setErr] = useState<string | null>(null);

  if (q.error) return <LoadError message={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading>Loading the evaluation</Loading>;
  const { evaluation: e, decision: d } = q.data;
  const rec = REC_LABEL[e.recommendation.recommendation];

  async function decide() {
    setErr(null);
    try {
      await api("POST", `/api/decisions/${d?.id}/human`, { decidedBy: by, decision, reason });
      q.reload();
    } catch (x) {
      setErr(describeError(x));
    }
  }
  async function appeal() {
    setErr(null);
    try {
      await api("POST", `/api/decisions/${d?.id}/appeals`, { openedBy: appealer, grounds });
      setGrounds(""); setAppealer("");
      q.reload();
    } catch (x) {
      setErr(describeError(x));
    }
  }

  return (
    <div className="wk">
      <PageHead back={{ href: href("evaluator", "rounds", e.roundId), label: "Round" }} title="Evaluation" lede={<>Generated {fmtDate(e.generatedAt)}. A recommendation is never a decision: a person records that.</>} />
      <AiNotice />

      <div className="eval-top">
        <section className={`ruling ${rec?.tone ?? "unknown"}`} aria-label="Recommendation from the system">
          <div className="label" style={{ color: "inherit" }}>Recommendation · not final</div>
          <div className="verdict">{rec?.text ?? e.recommendation.recommendation}</div>
          <div className="body">
            {e.recommendation.reasons.length > 0 && <ul>{[...new Set(e.recommendation.reasons)].map((r, i) => <li key={i}>{r}</li>)}</ul>}
            {e.recommendation.reviewFlags.length > 0 && (<><strong>For the reviewer</strong><ul>{[...new Set(e.recommendation.reviewFlags)].map((r, i) => <li key={i}>{r}</li>)}</ul></>)}
          </div>
        </section>

        <section className="wk-panel decision" aria-labelledby="decision-title">
          <h2 id="decision-title">Decision</h2>
          <p className="small muted">Made by a named person, recorded apart from the recommendation.</p>
          {d?.humanDecision ? (
            <div>
              <p><Chip tone="info">Decided: {d.humanDecision.decision}</Chip> by <strong>{d.humanDecision.decidedBy}</strong> on {fmtDate(d.humanDecision.decidedAt)}. {d.overridden ? <Chip tone="unknown">Differs from the recommendation</Chip> : null}</p>
              <p className="pre">{d.humanDecision.reason}</p>
              <p className="small muted">Recorded against rubric <span className="mono">{d.rubricHash.slice(0, 10)}</span> version {d.rubricVersion}.</p>
            </div>
          ) : (
            <form onSubmit={(ev) => { ev.preventDefault(); void decide(); }}>
              <p>No decision recorded. Nothing is final until a named person records one.</p>
              <div className="grid2">
                <Field label="Your name"><input type="text" value={by} onChange={(x) => setBy(x.target.value)} /></Field>
                <Field label="Decision"><select value={decision} onChange={(x) => setDecision(x.target.value as typeof decision)}><option value="advance">Advance</option><option value="hold">Hold</option><option value="decline">Decline</option></select></Field>
              </div>
              <Field label="Reason (required)"><textarea value={reason} onChange={(x) => setReason(x.target.value)} /></Field>
              <button className="btn" type="submit" disabled={!by.trim() || !reason.trim()}>Record decision</button>
            </form>
          )}
          {err && <Notice kind="error">{err}</Notice>}
          {d && d.appeals.length > 0 && (<><h3>Appeals</h3><ul>{d.appeals.map((a) => <li key={a.id}><strong>{a.openedBy}</strong> ({fmtDate(a.openedAt)}): {a.grounds}</li>)}</ul></>)}
          {d?.humanDecision && (
            <details>
              <summary>Open an appeal</summary>
              <form onSubmit={(ev) => { ev.preventDefault(); void appeal(); }}>
                <Field label="Who is appealing"><input type="text" value={appealer} onChange={(x) => setAppealer(x.target.value)} /></Field>
                <Field label="Grounds"><textarea value={grounds} onChange={(x) => setGrounds(x.target.value)} /></Field>
                <button className="btn secondary" type="submit" disabled={!appealer.trim() || !grounds.trim()}>Open appeal</button>
              </form>
            </details>
          )}
        </section>
      </div>

      {e.warnings.length > 0 && <Notice kind="warn"><strong>Limits of this run</strong><ul>{[...new Set(e.warnings)].map((w, i) => <li key={i}>{w}</li>)}</ul></Notice>}
      <div className="card">
        <h2>Artifacts</h2>
        <table>
          <thead><tr><th>Artifact</th><th>Treatment in this round</th></tr></thead>
          <tbody>
            {e.artifacts.filter((a) => a.outcome !== "not_applicable_absent" && a.outcome !== "permitted_absent").map((a) => (
              <tr key={a.artifact}>
                <td data-label="Artifact">{ARTIFACT_LABEL[a.artifact] ?? a.artifact}</td>
                <td data-label="Treatment">{OUTCOME[a.outcome] ?? a.outcome} {a.eligibilityGap ? <Chip tone="unknown">Needs review</Chip> : null}<div className="small muted">{a.note}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">Artifacts the round does not mention are not listed and carry no penalty.</p>
      </div>

      {e.technology.length > 0 && (
        <div className="card">
          <h2>Mandatory technology</h2>
          {e.technology.map((t) => (
            <div key={t.technology} className="ev">
              <div className="row"><strong>{t.technology}</strong><StatusChip status={t.status} /><Level level={t.achieved.level} /><span className="small">Level {t.achieved.level} ({t.achieved.levelName}) · required {t.requiredLevel}</span></div>
              <p>{t.explanation}</p>
              {t.evidenceDetails.length > 0 && <ul className="small">{t.evidenceDetails.map((x, i) => <li key={i}><span className="mono">{x.type}</span>: {x.detail}</li>)}</ul>}
              <p className="small muted">{t.limits.join(" ")}</p>
            </div>
          ))}
        </div>
      )}

      {e.repoAccess && e.repoAccess.status !== "not_supplied" && (
        <Notice kind={e.repoAccess.status === "read" ? "info" : "warn"}>
          <strong>Repository: {REPO_STATUS[e.repoAccess.status] ?? e.repoAccess.status}.</strong> {e.repoAccess.detail}
          {e.repoAccess.skipped && (e.repoAccess.skipped.tooLarge + e.repoAccess.skipped.unsafePath + e.repoAccess.skipped.ignoredFolder > 0) ? <> Left unread: {e.repoAccess.skipped.tooLarge} file(s) over the size limit, {e.repoAccess.skipped.ignoredFolder} in dependency or build folders, {e.repoAccess.skipped.unsafePath} with unsafe paths.</> : null}
          {e.repoAccess.status !== "read" ? <> Claims about this repository are shown as unverified, not as false.</> : null}
        </Notice>
      )}
      {e.repo && (
        <div className="card">
          <h2>Repository (read only, never run)</h2>
          <p className="small">{e.repo.url} · {e.repo.fileCount} file(s) read, {e.repo.testFileCount} test file(s) · languages: {Object.entries(e.repo.languages).map(([k, v]) => `${k} ${v}`).join(", ") || "none detected"} · CI config: {e.repo.hasCi ? "yes" : "no"} · README: {e.repo.hasReadme ? "yes" : "no"}{e.repo.truncated ? " · read limit reached" : ""}</p>
          {e.repo.topLevel?.length ? <p className="small muted">Top level: <span className="mono">{e.repo.topLevel.join("  ")}</span></p> : null}
          {e.repo.placeholderSignals.length > 0 ? (
            <details><summary>{e.repo.placeholderSignals.reduce((s, x) => s + x.count, 0)} placeholder or mock signal(s) in non-test code</summary>
              {e.repo.placeholderSignals.map((s) => <div key={s.id}><h3>{s.description} ({s.count})</h3><ul className="small">{s.locations.map((l, i) => <li key={i}><span className="mono">{l.file}:{l.line}</span> {l.excerpt}</li>)}</ul></div>)}
            </details>
          ) : <p className="small muted">No placeholder or mock signals found in non-test code.</p>}
        </div>
      )}

      {e.implementation.length > 0 && (
        <div className="card">
          <h2>Claimed features against the code</h2>
          <p className="small muted">Static reading can show that matching code exists. It cannot show that it runs, so the strongest status here is “partly verified”.</p>
          {e.implementation.map((f, i) => (
            <div key={i} className="ev"><div className="row"><strong>{f.feature}</strong><StatusChip status={f.status} /></div><p className="small">{f.detail}</p>{f.filesExamined?.length ? <p className="small muted mono">{f.filesExamined.join(", ")}</p> : null}</div>
          ))}
        </div>
      )}

      {e.dossier ? <><h2>Quality of the problem and solution</h2><UiPage page="report" report={{ source: "evaluation", id, embedded: true }} /></> : null}
    </div>
  );
}
