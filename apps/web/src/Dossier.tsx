import type { Dossier as DossierData } from "@reamplify/agents";
import { BoundsBar, Chip, Notice, fmtDate, shortHash } from "./ui";

const VERDICT_STYLE: Record<string, string> = { Qualified: "verified", Rejected: "reject", "Requires further investigation": "unknown" };

export function DossierView({ dossier }: { dossier: DossierData }) {
  const r = dossier.result;
  const evById = new Map(dossier.evidence.map((e) => [e.evidence.id, e]));
  return (
    <div>
      <div className={`ruling ${VERDICT_STYLE[r.verdict] ?? "unknown"}`}>
        <div className="label" style={{ color: "inherit" }}>Ruling · computed by the rubric engine from checked evidence</div>
        <div className="verdict">{r.verdict}</div>
        <div className="body">
          <BoundsBar lower={r.lowerBound} upper={r.upperBound} total={r.totalWeight} qualify={r.thresholds.qualify} reject={r.thresholds.reject} />
          <p className="small muted" style={{ marginTop: 8 }}>
            Coverage {Math.round(r.coverage * 100)}% of the rubric is backed by evidence. Unknown criteria are not counted as zero or as full marks: the bar shows both limits.
          </p>
          <ul>{r.reasoning.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      </div>

      {dossier.warnings.length > 0 && (
        <Notice kind="warn">
          <strong>Limits of this run</strong>
          <ul>{[...new Set(dossier.warnings)].map((w, i) => <li key={i}>{w}</li>)}</ul>
        </Notice>
      )}

      <div className="card">
        <h2>Criteria</h2>
        <table>
          <thead><tr><th>Criterion</th><th>Result</th><th>Basis</th></tr></thead>
          <tbody>
            {r.criteria.map((c) => (
              <tr key={c.criterionId}>
                <td data-label="Criterion"><strong>{c.name}</strong><div className="small muted">weight {c.weight}</div></td>
                <td data-label="Result">
                  {c.status === "scored" ? (
                    <><strong>{c.score} / 10</strong><div className="small muted">{c.points?.toFixed(1)} points</div></>
                  ) : (
                    <span className="unknown-cell">Unknown</span>
                  )}
                </td>
                <td data-label="Basis">
                  {c.status === "scored" ? <div>{c.rationale}</div> : (
                    <div>
                      {c.unknownReason}
                      {c.neededEvidence ? <div className="small muted">Needs: {c.neededEvidence}</div> : null}
                      {c.downgraded ? <div className="small"><Chip tone="unknown">Score discarded</Chip></div> : null}
                    </div>
                  )}
                  {c.evidenceIds.length > 0 && (
                    <div className="small" style={{ marginTop: 4 }}>
                      {c.evidenceIds.map((id) => <a key={id} className="mono" href={`#ev-${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`ev-${id}`)?.scrollIntoView({ block: "center" }); }} style={{ marginRight: 8 }}>{evById.has(id) ? id.slice(0, 11) : "missing"}</a>)}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {r.reconsider.length > 0 && (
        <div className="card">
          <h2>What would change this ruling</h2>
          <ul>{r.reconsider.map((x, i) => <li key={i}><Chip tone={x.type === "resolve_unknown" ? "unknown" : "reject"}>{x.type === "resolve_unknown" ? "Missing evidence" : "Contradicting evidence"}</Chip> {x.detail}</li>)}</ul>
        </div>
      )}

      <div className="card">
        <h2>Evidence ledger</h2>
        <p className="small muted">{dossier.evidence.filter((e) => e.countsAsEvidence).length} documented observation(s) can back a score. {dossier.evidence.filter((e) => !e.countsAsEvidence).length} item(s) are the agents' own reasoning (hypotheses) and never do.</p>
        {dossier.evidence.length === 0 && <div className="empty">No evidence items.</div>}
        {dossier.evidence.map((e) => {
          const ev = e.evidence;
          const prov = ev.provenance[0];
          return (
            <div className="ev" key={ev.id} id={`ev-${ev.id}`}>
              <div className="row">
                {e.countsAsEvidence ? <Chip tone="verified">Documented</Chip> : <Chip tone="hypothesis">Hypothesis · not evidence</Chip>}
                {ev.selfReported ? <Chip tone="unknown">Self-reported</Chip> : null}
                <Chip tone="info">{ev.stance}</Chip>
                <span className="small muted">{e.role === "problem-record" ? "problem record" : `${e.role} agent`}</span>
                <span className="mono muted">{ev.id.slice(0, 11)}</span>
              </div>
              <p style={{ margin: "4px 0" }}>{ev.claim}</p>
              {ev.quote ? <div className="quote">{ev.quote}</div> : null}
              {prov ? (
                <div className="small muted">
                  Source: {prov.sourceUrl ? <a href={prov.sourceUrl} target="_blank" rel="noreferrer noopener">{prov.sourceName}</a> : prov.sourceName} · {prov.accessMethod} · terms: {prov.licenseNote} · hash <span className="mono">{shortHash(prov.contentHash)}</span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {dossier.droppedFindings.length > 0 && (
        <details className="card">
          <summary>{dossier.droppedFindings.length} finding(s) dropped because the quote could not be verified</summary>
          <ul>{dossier.droppedFindings.map((d, i) => <li key={i}><span className="small muted">{d.role}:</span> {d.claim} <span className="small muted">({d.reason})</span></li>)}</ul>
        </details>
      )}

      {dossier.injectionAttempts.length > 0 && (
        <Notice kind="warn">
          <strong>Instruction-like text found in the material</strong>
          <p className="small">The agents reported text that tried to steer the evaluation. It was treated as data and did not change the result.</p>
          <ul>{dossier.injectionAttempts.map((x, i) => <li key={i}><span className="small">{x.role}:</span> <span className="quote" style={{ display: "inline" }}>{x.text}</span></li>)}</ul>
        </Notice>
      )}

      <div className="card">
        <h2>How this was produced</h2>
        <ul className="small">
          <li>Generated {fmtDate(dossier.generatedAt)} by {dossier.modelsUsed.length ? dossier.modelsUsed.join(", ") : "no model (nothing to analyse)"}.</li>
          <li>Rubric <span className="mono">{r.rubricId}</span> version {r.rubricVersion}, hash <span className="mono">{shortHash(r.rubricHash)}</span>.</li>
          <li>Sources read: {dossier.researchScope.importedSources} imported record(s), {dossier.researchScope.suppliedPages} supplied page(s). Web search: {dossier.researchScope.webSearch.replace("_", " ")}.</li>
          {dossier.gaps.map((g, i) => <li key={i}>{g.role} agent could not determine: {g.gaps.join("; ")}</li>)}
        </ul>
        {dossier.sources.length > 0 && (
          <details>
            <summary>{dossier.sources.length} source(s) read</summary>
            <ul className="small">{dossier.sources.map((s) => <li key={s.id}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.name}</a> : s.name} <span className="muted">· {s.accessMethod} · terms: {s.licenseNote}</span></li>)}</ul>
          </details>
        )}
      </div>
    </div>
  );
}
