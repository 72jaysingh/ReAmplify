import { useEffect, useRef, useState } from "react";
import type { Dossier as DossierData } from "@reamplify/agents";
import { AiNotice, BoundsBar, Chip, Notice, fmtDate, shortHash } from "./ui";

type Ledger = "all" | "doc" | "hyp";
const SECTIONS = [
  { id: "dos-ruling", label: "Ruling" },
  { id: "dos-criteria", label: "Criteria" },
  { id: "dos-change", label: "What would change it" },
  { id: "dos-evidence", label: "Evidence ledger" },
  { id: "dos-how", label: "How it was produced" },
];
function jump(id: string) {
  document.getElementById(id)?.scrollIntoView({ block: "start" });
}

const SHOWS: Record<string, string> = { problem_exists: "shows the problem exists", existing_solutions_fall_short: "shows solutions fall short", solution_would_help: "shows a solution helps" };
const CATEGORY: Record<string, string> = { institutional: "institutional", research: "research", community: "community forum", "other-web": "other website", "not-a-web-source": "not a web page" };
const VERDICT_STYLE: Record<string, string> = { Qualified: "verified", Rejected: "reject", "Requires further investigation": "unknown" };

/** True once the element has scrolled above the top of the window, so a compact ruling can stay in view. */
function useScrolledPast(ref: React.RefObject<HTMLElement | null>): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setPast(!!entry && !entry.isIntersecting && entry.boundingClientRect.bottom < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return past;
}
/** Jump to an evidence entry and open it, because the ledger entries are collapsed by default. */
function openEvidence(id: string) {
  const el = document.getElementById(`ev-${id}`);
  if (el instanceof HTMLDetailsElement) el.open = true;
  el?.scrollIntoView({ block: "center" });
}
/** `rail` adds an in-page index beside the dossier. It is for the dossier page, where the dossier is the whole page. `embedded` leaves out the AI notice, for a page that already shows one. */
export function DossierView({ dossier, rail = false, embedded = false }: { dossier: DossierData; rail?: boolean; embedded?: boolean }) {
  const r = dossier.result;
  const evById = new Map(dossier.evidence.map((e) => [e.evidence.id, e]));
  const rulingRef = useRef<HTMLDivElement>(null);
  const strip = useScrolledPast(rulingRef);
  const tone = VERDICT_STYLE[r.verdict] ?? "unknown";
  const [ledger, setLedger] = useState<Ledger>("all");
  const docCount = dossier.evidence.filter((e) => e.countsAsEvidence).length;
  const hypCount = dossier.evidence.length - docCount;
  const shown = dossier.evidence.filter((e) => ledger === "all" || (ledger === "doc" ? e.countsAsEvidence : !e.countsAsEvidence));
  const sections = SECTIONS.filter((s) => s.id !== "dos-change" || r.reconsider.length > 0);
  return (
    <div className={rail ? "dos has-rail" : "dos"}>
      {rail && (
        <nav className="dos-rail" aria-label="On this page">
          {sections.map((s) => <button key={s.id} type="button" onClick={() => jump(s.id)}>{s.label}</button>)}
        </nav>
      )}
      <div className="dos-main">
      {strip && (
        <div className={`ruling-strip ${tone}`} aria-hidden="true">
          <strong>{r.verdict}</strong>
          <span>between {Math.round(r.lowerBound)} and {Math.round(r.upperBound)} of {r.totalWeight} points, coverage {Math.round(r.coverage * 100)}%</span>
        </div>
      )}
      {embedded ? null : <AiNotice />}
      {dossier.reusedFrom && (
        <Notice kind="warn">
          <strong>Evidence reused from the shared library.</strong> It was found on {fmtDate(dossier.reusedFrom.researchedAt)} for a similar problem: “{dossier.reusedFrom.summary}”. Nothing new was searched. The ruling was still computed now, for this problem. Check that the evidence applies.
        </Notice>
      )}
      <div ref={rulingRef} id="dos-ruling" className={`ruling ruling-grid ${tone}`}>
        <div className="ruling-head">
          <div className="label" style={{ color: "inherit" }}>Ruling · computed by the rubric engine from checked evidence</div>
          <div className="verdict">{r.verdict}</div>
          <ul className="reasons">{r.reasoning.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
        <div className="ruling-range body">
          <BoundsBar lower={r.lowerBound} upper={r.upperBound} total={r.totalWeight} qualify={r.thresholds.qualify} reject={r.thresholds.reject} />
          <p className="small muted" style={{ marginTop: 8 }}>
            Coverage {Math.round(r.coverage * 100)}% of the rubric is backed by evidence. Unknown criteria are not counted as zero or as full marks: the bar shows both limits.
          </p>
        </div>
      </div>

      {dossier.warnings.length > 0 && (
        <Notice kind="warn">
          <strong>Limits of this run</strong>
          <ul>{[...new Set(dossier.warnings)].map((w, i) => <li key={i}>{w}</li>)}</ul>
        </Notice>
      )}

      <div className="card" id="dos-criteria">
        <h2>Criteria</h2>
        <table className="crit">
          <thead><tr><th>Criterion</th><th>Result</th><th>Basis</th></tr></thead>
          <tbody>
            {r.criteria.map((c) => (
              <tr key={c.criterionId}>
                <td data-label="Criterion"><strong>{c.name}</strong><div className="small muted">weight {c.weight}</div></td>
                <td data-label="Result">
                  {c.status === "scored" ? (
                    <><strong>{c.score} / 10</strong><div className="cbar" role="img" aria-label={`Scored ${c.score} of 10`}><i style={{ width: `${Math.max(0, Math.min(10, c.score ?? 0)) * 10}%` }} /></div><div className="small muted">{c.points?.toFixed(1)} points</div></>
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
                      {c.evidenceIds.map((id) => <a key={id} className="mono" href={`#ev-${id}`} onClick={(e) => { e.preventDefault(); setLedger("all"); requestAnimationFrame(() => openEvidence(id)); }} style={{ marginRight: 8 }}>{evById.has(id) ? id.slice(0, 11) : "missing"}</a>)}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {r.reconsider.length > 0 && (
        <div className="card" id="dos-change">
          <h2>What would change this ruling</h2>
          <ul>{r.reconsider.map((x, i) => <li key={i}><Chip tone={x.type === "resolve_unknown" ? "unknown" : "reject"}>{x.type === "resolve_unknown" ? "Missing evidence" : "Contradicting evidence"}</Chip> {x.detail}</li>)}</ul>
        </div>
      )}

      <div className="card" id="dos-evidence">
        <h2>Evidence ledger</h2>
        {dossier.sourceSummary && dossier.sourceSummary.length > 0 && (
          <p className="small">Independent sources: <strong>{dossier.sourceSummary.length}</strong>. {dossier.sourceSummary.map((s) => `${s.site} (${s.items} item${s.items === 1 ? "" : "s"}, ${CATEGORY[s.category] ?? s.category})`).join("; ")}. Several items from one site count as one source. The kind of site is a label, not a credibility score.</p>
        )}
        <p className="small muted">{dossier.evidence.filter((e) => e.countsAsEvidence).length} documented observation(s) can back a score. {dossier.evidence.filter((e) => !e.countsAsEvidence).length} item(s) are the agents' own reasoning (hypotheses) and never do.</p>
        {dossier.evidence.length > 0 && (
          <div className="lib-filter ledger-filter" role="group" aria-label="Show evidence items">
            <button type="button" aria-pressed={ledger === "all"} onClick={() => setLedger("all")}>All <b>{dossier.evidence.length}</b></button>
            <button type="button" aria-pressed={ledger === "doc"} onClick={() => setLedger("doc")}>Documented <b>{docCount}</b></button>
            <button type="button" aria-pressed={ledger === "hyp"} onClick={() => setLedger("hyp")}>Hypotheses <b>{hypCount}</b></button>
          </div>
        )}
        {dossier.evidence.length === 0 && <div className="empty">No evidence items.</div>}
        {dossier.evidence.length > 0 && shown.length === 0 && <div className="empty">No items of this kind in this dossier.</div>}
        {shown.map((e) => {
          const ev = e.evidence;
          const prov = ev.provenance[0];
          return (
            <details className="ev" key={ev.id} id={`ev-${ev.id}`}>
              <summary>
                {e.countsAsEvidence ? <Chip tone="verified">Documented</Chip> : <Chip tone="hypothesis">Hypothesis, not evidence</Chip>}
                <Chip tone="info">{ev.stance}</Chip>
                {ev.shows && ev.shows !== "other" ? <Chip tone="info">{SHOWS[ev.shows]}</Chip> : null}
                <span className="ev-claim">{ev.claim}</span>
              </summary>
              <div className="ev-body">
                <div className="small muted">
                  {e.role === "problem-record" ? "Problem record" : `${e.citedBy && e.citedBy.length > 1 ? `cited by ${e.citedBy.join(", ")} agents` : `${e.role} agent`}`} <span className="mono">{ev.id.slice(0, 11)}</span>
                  {ev.selfReported ? <> <Chip tone="unknown">Self-reported</Chip></> : null}
                </div>
                {ev.quote ? <div className="quote">{ev.quote}</div> : null}
                {prov ? (
                  <div className="small muted">
                    Source: {prov.sourceUrl ? <a href={prov.sourceUrl} target="_blank" rel="noreferrer noopener">{prov.sourceName}</a> : prov.sourceName} · {prov.accessMethod} · terms: {prov.licenseNote} · hash <span className="mono">{shortHash(prov.contentHash)}</span>
                  </div>
                ) : null}
              </div>
            </details>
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

      <div className="card" id="dos-how">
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
    </div>
  );
}
