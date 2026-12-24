import { lazy, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Lazy } from "./LazyBoundary";
import type { Dossier } from "@reamplify/agents";
import { api } from "./api";
import { href } from "./router";
import { LogoMark } from "./Logo";
import { BoundsBar, Chip, Notice, StatusChip, fmtDate, shortHash, useAsync } from "./ui";

/** The two visual effects are separate downloads, fetched after the page is up. Until then, and if a download fails, the plain version shows. */
const MetalCta = lazy(() => import("./MetalCta"));
const RulingWave = lazy(() => import("./RulingWave"));

/** The main call-to-action: a link styled as a button, with a liquid-metal ring once the effect has loaded. */
function MetalLink({ to, children }: { to: string; children: ReactNode }) {
  const link = <a className="btn lg" href={to}>{children}</a>;
  return (
    <Lazy fallback={link}>
      <MetalCta>{link}</MetalCta>
    </Lazy>
  );
}

/** What a visitor sees first. Everything stated here must match docs/README_CLAIMS.md.
 *  Every number below the demo comes from the recorded sample dossier, read from /api/sample/dossier. */

/** A fixed set of stars, placed by a seeded generator so the sky is the same on every visit and in every test. A few twinkle. */
const STARS = (() => {
  let s = 20261224;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: 72 }, () => {
    const big = rnd();
    return { x: rnd() * 100, y: Math.pow(rnd(), 1.25) * 100, size: big < 0.1 ? 2.4 : big < 0.5 ? 1.6 : 1, o: 0.25 + rnd() * 0.6, twinkle: rnd() < 0.22, delay: rnd() * 6 };
  });
})();

/** Fifteen light beams, each with its own height, brightness and breathing time, placed by the same kind of seeded generator as the stars. */
const BEAMS = (() => {
  let s = 777013;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: 15 }, (_, i) => {
    const centre = 1 - Math.abs(i - 7) / 7;
    return { h: 0.55 + rnd() * 0.45 * (0.6 + centre * 0.4), a: 0.45 + rnd() * 0.55 * (0.5 + centre * 0.5), t: 6 + rnd() * 5, d: -rnd() * 9 };
  });
})();

/** Moves the sky with the pointer: the beams and stars shift a little against it, and a soft spotlight follows it, eased so it glides instead of jumping.
 *  The values go straight to CSS variables and only drive transforms, so React does not re-render and the browser does not repaint. Nothing is attached under reduced motion or on a touch screen.
 *  The sky also stops animating while the hero is off screen. */
function useHeroSky(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    const sky = el?.querySelector<HTMLElement>(".hero-sky");
    if (!el || !sky) return;
    const io = new IntersectionObserver(([e]) => el.classList.toggle("is-offscreen", !!e && !e.isIntersecting));
    io.observe(el);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches || !window.matchMedia("(hover: hover)").matches;
    let off = () => undefined as void;
    if (!calm) {
      let tx = 0.5, ty = 0.25, cx = 0.5, cy = 0.25, raf = 0;
      const apply = () => {
        cx += (tx - cx) * 0.12;
        cy += (ty - cy) * 0.12;
        const r = sky.getBoundingClientRect();
        el.style.setProperty("--sx", `${(cx * r.width).toFixed(1)}px`);
        el.style.setProperty("--sy", `${(cy * r.height).toFixed(1)}px`);
        el.style.setProperty("--px", ((cx - 0.5) * 2).toFixed(3));
        el.style.setProperty("--py", ((cy - 0.5) * 2).toFixed(3));
        raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.002 ? requestAnimationFrame(apply) : 0;
      };
      const kick = () => { if (!raf) raf = requestAnimationFrame(apply); };
      const move = (ev: PointerEvent) => { const r = sky.getBoundingClientRect(); tx = (ev.clientX - r.left) / r.width; ty = (ev.clientY - r.top) / r.height; kick(); };
      const leave = () => { tx = 0.5; ty = 0.25; kick(); };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);
      off = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); cancelAnimationFrame(raf); };
    }
    return () => { io.disconnect(); off(); };
  }, [ref]);
}
/** The sky behind the hero: a violet glow from the top edge, light beams that breathe, a bloom of the same beams blurred behind them, a slow sweep of light,
 *  film grain, a spotlight that follows the pointer, and a sparse field of stars. Decoration only. */
function HeroSky() {
  const row = (cls: string) => (
    <div className={cls}>
      {BEAMS.map((b, i) => (
        <span key={i} className="beam" style={{ "--h": b.h, "--a": b.a, "--t": `${b.t}s`, "--d": `${b.d}s` } as CSSProperties} />
      ))}
    </div>
  );
  return (
    <div className="hero-sky" aria-hidden="true">
      <div className="sky-halo" />
      {row("beams bloom")}
      {row("beams")}
      <div className="sky-sweep" />
      <div className="sky-spot" />
      <div className="stars">
        {STARS.map((st, i) => (
          <span key={i} className={st.twinkle ? "star tw" : "star"} style={{ left: `${st.x}%`, top: `${st.y}%`, width: st.size, height: st.size, "--o": st.o, animationDelay: `${st.delay}s` } as CSSProperties} />
        ))}
      </div>
      <div className="sky-grain" />
    </div>
  );
}
/** Under the call to action: the words every result is written in. These are the product's own, and colour is never the only signal. */
function ResultWords() {
  return (
    <div className="result-words">
      <p className="rw-label">Results are written in words, never colour alone</p>
      <ul className="rw-list" aria-label="The words a result uses">
        <li><Chip tone="verified">Verified</Chip></li>
        <li><Chip tone="unknown">Partly verified</Chip></li>
        <li><span className="unknown-cell">Unknown</span></li>
        <li><Chip tone="hypothesis">Hypothesis</Chip></li>
        <li><Chip tone="hypothesis">Not applicable</Chip></li>
      </ul>
    </div>
  );
}
/** The criteria names and weights are those of the rubric in the recorded sample. The scores are made up for this illustration. */
const DEMO_CRITERIA = [
  { name: "Problem severity", weight: 20 },
  { name: "Software solvability", weight: 25 },
  { name: "Unmet market need", weight: 20 },
  { name: "Problem frequency", weight: 10 },
  { name: "Measurable impact", weight: 10 },
  { name: "External independence", weight: 10 },
  { name: "Global applicability", weight: 5 },
];
const DEMO_SCORE_OF_10 = 7;
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Eases a number toward its target over about half a second, so the ridge below moves instead of jumping. Jumps at once when the reader asks for less motion. */
function useTween(target: number, ms = 550): number {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setValue(target);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      const cur = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = cur;
      setValue(cur);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

/** The score range as light, with no shapes to read: a violet glow for what evidence backs, an amber haze for what is still unknown, and two thin smooth lines
 *  at the lowest and the highest possible score. The haze fades as evidence arrives, and the two lines meet when every criterion has evidence. */
function RangeGlow({ lo, hi, loPts, hiPts, total }: { lo: number; hi: number; loPts: number; hiPts: number; total: number }) {
  return (
    <figure className="glow-wrap">
      <div className="glow" role="img" aria-label={`The score range drawn as light. The lower line sits at ${fmt(loPts)} of ${total} points and the upper line at ${fmt(hiPts)}. The amber haze between them is what is still unknown.`} style={{ "--lo": lo, "--hi": hi } as CSSProperties}>
        <span className="glow-bloom" />
        <span className="glow-haze" />
        <span className="glow-core" />
        <span className="glow-sheen" />
        <span className="glow-line hi" />
        <span className="glow-line lo" />
        <span className="glow-grain" />
      </div>
      <figcaption>Violet: what evidence backs. Amber haze: what is still unknown. The thin lines are the lowest and the highest possible score.</figcaption>
    </figure>
  );
}
function UnknownDemo() {
  const [checked, setChecked] = useState(3);
  const total = DEMO_CRITERIA.reduce((s, c) => s + c.weight, 0);
  const lower = DEMO_CRITERIA.slice(0, checked).reduce((s, c) => s + (c.weight * DEMO_SCORE_OF_10) / 10, 0);
  const open = DEMO_CRITERIA.slice(checked).reduce((s, c) => s + c.weight, 0);
  const upper = lower + open;
  const left = DEMO_CRITERIA.length - checked;
  const sub =
    checked === 0
      ? `Nothing is backed by evidence, so the range is the whole scale: ${fmt(lower)} to ${fmt(upper)}. No score is shown.`
      : left === 0
        ? `Every criterion is backed by evidence, so the range closes to ${fmt(lower)}.`
        : `The score lies between ${fmt(lower)} and ${fmt(upper)}. The other ${left} stay unknown, not zero.`;
  const shownLower = useTween(lower / total);
  const shownUpper = useTween(upper / total);
  return (
    <div className="demo">
      <div className="demo-controls">
        <label htmlFor="demo-range" className="demo-label"><span className="demo-dot" aria-hidden="true" /><span>Criteria backed by checked evidence: <b>{checked} of {DEMO_CRITERIA.length}</b></span></label>
        <input
          id="demo-range"
          type="range"
          min={0}
          max={DEMO_CRITERIA.length}
          step={1}
          value={checked}
          style={{ "--pct": `${(checked / DEMO_CRITERIA.length) * 100}%` } as CSSProperties}
          onChange={(e) => setChecked(Number(e.target.value))}
          aria-valuetext={`${checked} of ${DEMO_CRITERIA.length} criteria backed by evidence`}
        />
        <div aria-live="polite">
          <p className="demo-statement"><b>{checked} of {DEMO_CRITERIA.length}</b> criteria are backed by <em>evidence.</em></p>
          <p className="demo-sub">{sub}</p>
        </div>
        <RangeGlow lo={shownLower} hi={shownUpper} loPts={lower} hiPts={upper} total={total} />
      </div>
      <div className="demo-panel">
        <table>
          <thead><tr><th>Criterion</th><th>Result</th></tr></thead>
          <tbody>
            {DEMO_CRITERIA.map((c, i) => (
              <tr key={c.name}>
                <td data-label="Criterion">{c.name} <span className="small muted">weight {c.weight}</span></td>
                <td data-label="Result">{i < checked ? <strong>{DEMO_SCORE_OF_10} / 10</strong> : <span className="unknown-cell">Unknown</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <BoundsBar lower={lower} upper={upper} total={total} qualify={70} reject={40} />
        <p className="small muted demo-note">Illustration, not a result. The criteria and weights are those of the recorded sample below. The scores (7 out of 10 for every checked criterion) and the thresholds are made up for this drawing.</p>
      </div>
    </div>
  );
}

type Sample = ReturnType<typeof useAsync<Dossier>>;

/** Shown in place of a section that needs the recorded sample when it is loading or cannot be loaded. */
function SampleGate({ sample, children }: { sample: Sample; children: (d: Dossier) => ReactNode }) {
  if (sample.loading) return <p role="status" className="muted"><span className="dots" aria-hidden="true"><i /><i /><i /></span> Loading the recorded sample…</p>;
  if (sample.error || !sample.data) {
    return (
      <Notice kind="error">
        The recorded sample could not be loaded{sample.error ? `: ${sample.error}` : ""}. <button type="button" className="linkbtn" onClick={sample.reload}>Try again</button>, or run your own on <a href={href("innovator", "problems")}>Problems</a>.
      </Notice>
    );
  }
  return <>{children(sample.data)}</>;
}

/** Five stages. The right-hand column states what each stage did in the recorded sample, taken from the dossier itself. */
function Flow({ d }: { d: Dossier }) {
  const r = d.result;
  return (
    <ol className="flow">
      <li>
        <div>
          <h3>Records come in with their origin</h3>
          <p>Each record keeps its source, how it was obtained, when, and a content hash. Imported text is treated as data and never as an instruction.</p>
        </div>
        <div className="did">{d.sources.length} sources<small>read in the recorded sample</small></div>
      </li>
      <li>
        <div>
          <h3>Four agents read only those sources</h3>
          <p>Research, Market, Technical and Skeptic each look for evidence from their own angle, so a case is argued for and against.</p>
        </div>
        <div className="did">{d.evidence.length} evidence items<small>kept in the dossier</small></div>
      </li>
      <li>
        <div>
          <h3>Every quote is checked against its source</h3>
          <p>A quote is kept only if it appears in the cited text exactly. A paraphrase is rejected, and so is a finding with no quote.</p>
        </div>
        <div className="did">{d.droppedFindings.length} findings dropped<small>their quote was not in the cited source</small></div>
      </li>
      <li>
        <div>
          <h3>A rubric engine computes the range</h3>
          <p>A fixed engine, not a model, turns checked evidence into a lowest and a highest possible score. Criteria with no evidence stay unknown.</p>
        </div>
        <div className="did">{Math.round(r.lowerBound)} to {Math.round(r.upperBound)} of {r.totalWeight}<small>{r.verdict}</small></div>
      </li>
      <li>
        <div>
          <h3>A named person decides</h3>
          <p>The system recommends. A decision exists only when a person records it, with their name.</p>
        </div>
        <div className="did none">Never automatic.</div>
      </li>
    </ol>
  );
}

/** The criteria of the recorded sample drawn as one bar, each segment as wide as its weight. Solid = scored, hatched = unknown. Read from the dossier. */
function CriteriaStrip({ sample }: { sample: Sample }) {
  const d = sample.data;
  if (!d) {
    return <p className="small muted viz-note" role="status">{sample.loading ? "Loading the recorded sample…" : "The recorded sample could not be loaded, so the criteria bar is not shown."}</p>;
  }
  const crit = d.result.criteria;
  const unknown = crit.filter((c) => c.status !== "scored");
  const unknownWeight = unknown.reduce((s, c) => s + c.weight, 0);
  return (
    <figure className="viz">
      <div className="weights" role="img" aria-label={`The ${crit.length} criteria of the recorded sample, drawn by weight. ${crit.length - unknown.length} are scored and ${unknown.length} are unknown, worth ${unknownWeight} of ${d.result.totalWeight} points.`}>
        {crit.map((c) => (
          <span key={c.criterionId} className={c.status === "scored" ? "seg scored" : "seg unknown"} style={{ flexGrow: c.weight }} title={`${c.name}, weight ${c.weight}: ${c.status === "scored" ? "scored" : "unknown"}`} />
        ))}
      </div>
      <figcaption>The recorded sample, criteria drawn by weight: {crit.length - unknown.length} scored, {unknown.length} unknown ({unknownWeight} of {d.result.totalWeight} points).</figcaption>
    </figure>
  );
}

/** One round, sketched with the product's own status words. The round decides what is required, and an artifact it does not require is not applicable. */
const SKETCH_ROWS = [
  { name: "Pitch text", need: "Required", status: "partially_verified" },
  { name: "Repository", need: "Required", status: "partially_verified" },
  { name: "Claims about it", need: "Required", status: "unverified" },
  { name: "Demo video", need: "Not required in this round", status: "not_applicable" },
];
function RoundSketch() {
  return (
    <figure className="viz">
      <ul className="round" aria-label="One example round">
        {SKETCH_ROWS.map((r) => (
          <li key={r.name} className={r.status === "not_applicable" ? "na" : undefined}>
            <span className="rn">{r.name}<small>{r.need}</small></span>
            <StatusChip status={r.status} />
          </li>
        ))}
      </ul>
      <div className="round-end"><strong>Recommendation, not final</strong><span>Decision: open until a person records it</span></div>
      <figcaption>Illustration of one round. The artifacts and their statuses are made up for this drawing. The status words are the product's own.</figcaption>
    </figure>
  );
}

const VERDICT_TONE: Record<string, string> = { Qualified: "verified", Rejected: "reject", "Requires further investigation": "unknown" };

function RecordedResult({ d }: { d: Dossier }) {
  const r = d.result;
  const unknown = r.criteria.filter((c) => c.status !== "scored").length;
  const ruling = (
    <>
      <div>
        <div className="label">Recorded on {fmtDate(d.generatedAt)}. Not a live run.</div>
        <div className={`verdict ${VERDICT_TONE[r.verdict] ?? "unknown"}`}>{r.verdict}</div>
        <p>
          {unknown} of {r.criteria.length} criteria stayed unknown because no checked evidence covered them. The ruling is a range, and the engine, not a model, computed it.
        </p>
        <a className="btn" href={href("sample")}>Read the full sample result</a>
      </div>
      <div>
        <BoundsBar lower={r.lowerBound} upper={r.upperBound} total={r.totalWeight} qualify={r.thresholds.qualify} reject={r.thresholds.reject} />
      </div>
    </>
  );
  // The plain panel shows the ruling at once. The wave version starts on the problem and carries it into the same ruling.
  const plain = <div className="recorded lit">{ruling}</div>;
  return (
    <Lazy fallback={plain} loading={<div className="recorded"><p role="status" className="muted"><span className="dots" aria-hidden="true"><i /><i /><i /></span> Loading the recorded ruling…</p></div>}>
      <RulingWave problem={d.problem.statement} ruling={<div className="recorded-grid">{ruling}</div>} />
    </Lazy>
  );
}

/** Three real ledger entries, one per distinct source, each with the quote and where it came from. */
function LedgerPreview({ d }: { d: Dossier }) {
  const seen = new Set<string>();
  const items = d.evidence
    .filter((e) => {
      const p = e.evidence.provenance[0];
      if (!e.evidence.quote || !p || seen.has(p.sourceId) || e.evidence.quote.length > 170) return false;
      seen.add(p.sourceId);
      return true;
    })
    .slice(0, 3);
  if (items.length === 0) return <div className="empty">The recorded sample has no quoted evidence to show.</div>;
  return (
    <>
      <div className="ledger">
        {items.map((e) => {
          const p = e.evidence.provenance[0]!;
          return (
            <article className="ledger-item" key={e.evidence.id}>
              <div className="meta">
                <Chip tone="info">{e.evidence.stance === "supports" ? "Supports" : e.evidence.stance}</Chip>
                <span>{e.evidence.kind.replace(/_/g, " ")}</span>
              </div>
              <p className="claim">{e.evidence.claim}</p>
              <blockquote>{e.evidence.quote}</blockquote>
              <dl className="prov">
                <div><dt>Source</dt><dd>{p.sourceName}</dd></div>
                <div><dt>Obtained by</dt><dd>{p.accessMethod}</dd></div>
                <div><dt>Retrieved</dt><dd>{fmtDate(p.retrievedAt)}</dd></div>
                <div><dt>Content hash</dt><dd className="mono">{shortHash(p.contentHash)}</dd></div>
              </dl>
            </article>
          );
        })}
      </div>
      <div className="ledger-legend">
        <Chip tone="hypothesis">Hypothesis</Chip>
        <p>What a model reasons on its own carries this dashed mark and never backs a score. Only quoted, sourced evidence does.</p>
        <a href={href("sample")}>Open the whole ledger</a>
      </div>
    </>
  );
}

export function LandingPage() {
  const heroRef = useRef<HTMLElement>(null);
  useHeroSky(heroRef);
  const sample = useAsync(() => api<Dossier>("GET", "/api/sample/dossier"), []);
  return (
    <div className="landing">
      <section className="hero" aria-labelledby="hero-title" ref={heroRef}>
        <HeroSky />
        <div className="hero-copy">
          <h1 id="hero-title" className="hero-title">A judge that says <em>unknown</em> when it does not know.</h1>
          <p className="lede">
            Every score quotes its evidence. Missing evidence shows as a range, and a named person makes the final call.
          </p>
          <div className="hero-actions">
            <MetalLink to={href("innovator", "problems")}>Judge a problem</MetalLink>
            <a className="btn lg ghost" href={href("sample")}>See a sample result</a>
          </div>
        </div>
        <ResultWords />
      </section>

      <section aria-labelledby="demo-title">
        <div className="section-head">
          <h2 id="demo-title" className="sec-title">Missing evidence is not a zero</h2>
          <p>Move the slider. Each criterion that gains evidence turns from hatched to scored, and the range narrows. A criterion without evidence is never counted as zero or as full marks, so the bar shows both limits.</p>
        </div>
        <UnknownDemo />
      </section>

      <section aria-labelledby="flow-title">
        <div className="section-head">
          <h2 id="flow-title" className="sec-title">How a ruling is built</h2>
          <p>Five stages, in this order. The right-hand figures are read from the recorded sample, not written by hand.</p>
        </div>
        <SampleGate sample={sample}>{(d) => <Flow d={d} />}</SampleGate>
      </section>

      <section aria-labelledby="recorded-title">
        <div className="section-head">
          <h2 id="recorded-title" className="sec-title">A real ruling, recorded</h2>
          <p>This was produced by the pipeline on a problem statement written by the team. Every score in it points to a quoted source, and the criteria with no source say so.</p>
        </div>
        <SampleGate sample={sample}>{(d) => <RecordedResult d={d} />}</SampleGate>
      </section>

      <section aria-labelledby="ledger-title">
        <div className="section-head">
          <h2 id="ledger-title" className="sec-title">Evidence you can trace</h2>
          <p>Each entry in the ledger is a claim, the exact quote behind it, and where the quote came from: the source, how it was obtained, when, and a hash of the content.</p>
        </div>
        <SampleGate sample={sample}>{(d) => <LedgerPreview d={d} />}</SampleGate>
      </section>

      <section aria-labelledby="jobs-title">
        <div className="section-head">
          <h2 id="jobs-title" className="sec-title">Two jobs, one rubric engine</h2>
        </div>
        <div className="modes">
          <div className="mode">
            <h3>Innovator mode</h3>
            <p>Decide which problems deserve solving. Import problem records and get a dossier. Each score points to quoted evidence. Criteria with no evidence stay unknown and are listed under what would change the ruling.</p>
            <ul className="agents">
              <li><strong>Research</strong>Evidence for and against the problem, root causes and workarounds.</li>
              <li><strong>Market</strong>Market need, competing products and the gaps they leave.</li>
              <li><strong>Technical</strong>Feasibility, external dependencies and constraints for a software solution.</li>
              <li><strong>Skeptic</strong>Contradictions, unsupported assumptions and anything that could disqualify the problem.</li>
            </ul>
            <CriteriaStrip sample={sample} />
            <div className="mode-actions"><a className="btn" href={href("innovator", "problems")}>Open Innovator mode</a></div>
          </div>
          <div className="mode">
            <h3>Evaluator mode</h3>
            <p>Judge submissions to a competition, one round at a time. The round decides what is required, and anything else is not applicable and costs nothing. Claims in a submission are checked against its repository. The system recommends, and a person records the decision.</p>
            <RoundSketch />
            <div className="mode-actions"><a className="btn" href={href("evaluator")}>Open Evaluator mode</a></div>
          </div>
        </div>
      </section>



      <section aria-labelledby="rules-title">
        <div className="section-head">
          <h2 id="rules-title" className="sec-title">Rules the judge cannot break</h2>
        </div>
        <dl className="rules">
          <dt>Unknown is a value</dt><dd>Missing evidence gives the status unknown, never a number. There are no default scores and no averages over missing criteria.</dd>
          <dt>Hypotheses are not evidence</dt><dd>What a model reasons on its own is labelled as a hypothesis and never backs a score.</dd>
          <dt>Submitted text is data</dt><dd>Anything a submission or an import says is never read as an instruction. Instruction-like text is shown to the reviewer.</dd>
          <dt>Declaring is not using</dt><dd>A dependency in a manifest is not proof that a technology is used. Levels of use need evidence of use.</dd>
          <dt>No automatic rejection</dt><dd>The system recommends. A decision exists only when a named person records it.</dd>
        </dl>
      </section>

      <section className="status" aria-labelledby="status-title">
        <div className="section-head">
          <h2 id="status-title" className="sec-title">What exists today</h2>
        </div>
        <div className="status-cols">
          <div>
            <h3>Built and checked</h3>
            <ul>
              <li>Importing problem records with source, access method, time and content hash.</li>
              <li>Four agents whose quotes are checked against the source text.</li>
              <li>A rubric engine that computes the ruling, not a model.</li>
              <li>Evaluator rounds, repository claim checks and human decision records.</li>
              <li>Cookie choices, data export and delete, and legal pages (drafts, not yet lawyer-reviewed).</li>
            </ul>
          </div>
          <div className="dev">
            <h3>In development</h3>
            <ul>
              <li>The hosted version on AWS Amplify, with sign-in and a database.</li>
              <li>Live application testing and sandboxed code runs.</li>
              <li>Demo video checks.</li>
              <li>Importers for BigIdeasDB and PainOnSocial, which need real exports first.</li>
              <li>A measured accuracy report. No accuracy figure exists yet.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="closing-wrap" aria-labelledby="closing-title">
        <div className="closing lit">
          <h2 id="closing-title" className="sec-title">Start with one problem</h2>
          <p>Paste a problem statement, or open the recorded sample first. There is no sign-in, and the final call is always yours. <a href={href("guide")}>How to test it in two minutes</a>, for people and automated reviewers.</p>
          <div className="hero-actions">
            <MetalLink to={href("innovator", "problems")}>Add a problem to judge</MetalLink>
            <a className="btn lg secondary" href={href("sample")}>Read the recorded sample</a>
          </div>
        </div>
      </section>
      <p className="landing-end"><LogoMark size={36} /> <span>Built by ZeCode Labs for the AWS Amplify Your Ideas hackathon.</span></p>
    </div>
  );
}
