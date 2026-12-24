import { useEffect, useMemo, useState } from "react";
import { ARTIFACT_TYPES, TECH_LEVELS, type ArtifactType } from "@reamplify/core";
import type { Competition, Round } from "@reamplify/server";
import { api, describeError } from "../api";
import { go, href } from "../router";
import { Chip, Empty, Field, LoadError, Loading, Notice, PageHead, Segmented, fmtDate, useAsync } from "../ui";

export const ARTIFACT_LABEL: Record<string, string> = {
  problem_statement: "Problem statement", proposed_solution: "Proposed solution", application_form: "Application form", pitch_deck: "Pitch deck (text)",
  technical_documentation: "Technical documentation", github_repository: "GitHub repository", deployed_application_url: "Deployed application URL",
  demo_video: "Demo video", sample_datasets: "Sample datasets", authorized_cloud_evidence: "Authorized cloud evidence",
};

export function CompetitionsPage() {
  const list = useAsync(() => api<Competition[]>("GET", "/api/competitions"), []);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleErr, setSampleErr] = useState<string | null>(null);
  async function runSample() {
    setSampleBusy(true);
    setSampleErr(null);
    try {
      const r = await api<{ evaluationId: string }>("POST", "/api/sample/evaluation", {});
      go("evaluator", "evaluations", r.evaluationId);
    } catch (e) {
      setSampleErr(describeError(e));
      setSampleBusy(false);
    }
  }
  async function create() {
    setErr(null);
    try {
      const c = await api<Competition>("POST", "/api/competitions", { name, ...(description ? { description } : {}) });
      go("evaluator", "competitions", c.id);
    } catch (e) {
      setErr(describeError(e));
    }
  }
  return (
    <div className="wk">
      <PageHead title="Competitions" lede="A competition has rounds. Each round states which artifacts are required, how they are scored, and which technologies are mandatory. Nothing outside the round's rules is held against a participant." />
      <section className="wk-panel sample lit" aria-labelledby="sample-eval">
        <div className="sample-copy">
          <h2 id="sample-eval">Try a sample evaluation in one step</h2>
          <p>A competition, rubric, round and submission are already set up. One press runs the real pipeline and ends in a recommendation that is not final until a person records a decision.</p>
          <ul className="did-list">
            <li><strong>Reads</strong> the submission's texts.</li>
            <li><strong>Downloads</strong> a public repository as an archive. It only reads the files and never runs them.</li>
            <li><strong>Checks</strong> four claims against those files. One claim is false on purpose, so you can see an unsupported claim reported as unverified.</li>
          </ul>
        </div>
        <div className="sample-act">
          <button className="btn lg" type="button" disabled={sampleBusy} onClick={() => void runSample()}>{sampleBusy ? "Evaluating…" : "Run the sample evaluation"}</button>
          {sampleBusy && <p className="busy small" role="status">Reading the texts and the repository. This can take up to a minute.</p>}
          <p className="small muted">The submission text is written by the ReAmplify team. The repository belongs to a third party and is used only as public test material. Takes 10 to 60 seconds and counts as one of your 5 model-backed runs a day.</p>
          {sampleErr && <Notice kind="error">{sampleErr}</Notice>}
        </div>
      </section>

      <div className="wk-cols">
        <section className="wk-sec" aria-labelledby="comp-list">
          <div className="wk-sec-head"><h2 id="comp-list">Your competitions</h2></div>
          {list.error && <LoadError message={list.error} onRetry={list.reload} />}
          {list.loading && !list.data && <Loading>Loading competitions</Loading>}
          {list.data?.length === 0 && <Empty>No competitions yet. Create one, or run the sample above.</Empty>}
          <ul className="list wk-rows">
            {list.data?.map((c) => (
              <li key={c.id}><a className="item" href={href("evaluator", "competitions", c.id)}><div className="title">{c.name}</div><div className="small muted">{c.description || "No description"} · created {fmtDate(c.createdAt)}</div></a></li>
            ))}
          </ul>
        </section>
        <form className="wk-panel" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <h2>New competition</h2>
          <Field label="Name"><input type="text" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Description (optional)"><input type="text" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <button className="btn" type="submit" disabled={!name.trim()}>Create competition</button>
          {err && <Notice kind="error">{err}</Notice>}
        </form>
      </div>
    </div>
  );
}
interface PresetsResponse {
  stages: string[];
  presets: Record<string, { required: ArtifactType[]; permitted: ArtifactType[] }>;
  criteriaSuggestions: Record<string, { name: string; independent: boolean }[]>;
}

type Access = "none" | "permitted" | "required";
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "criterion";

export function CompetitionPage({ id }: { id: string }) {
  const comps = useAsync(() => api<Competition[]>("GET", "/api/competitions"), []);
  const rounds = useAsync(() => api<Round[]>("GET", `/api/competitions/${id}/rounds`), [id]);
  const presets = useAsync(() => api<PresetsResponse>("GET", "/api/stage-presets"), []);
  const comp = comps.data?.find((c) => c.id === id);

  const [roundName, setRoundName] = useState("");
  const [stage, setStage] = useState("problem-only");
  const [access, setAccess] = useState<Record<string, Access>>({});
  const [criteria, setCriteria] = useState<{ name: string; weight: number; independent: boolean; on: boolean }[]>([]);
  const [qualifyPct, setQualifyPct] = useState(70);
  const [rejectPct, setRejectPct] = useState(40);
  const [coveragePct, setCoveragePct] = useState(70);
  const [video, setVideo] = useState(false);
  const [techs, setTechs] = useState<{ technology: string; minimumLevel: number; effect: "eligibility" | "scoring" | "both" }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const p = presets.data;
    if (!p) return;
    const pre = p.presets[stage];
    if (!pre) return;
    const next: Record<string, Access> = {};
    for (const t of ARTIFACT_TYPES) next[t] = pre.required.includes(t) ? "required" : pre.permitted.includes(t) ? "permitted" : "none";
    setAccess(next);
    setCriteria((p.criteriaSuggestions[stage] ?? []).map((c) => ({ name: c.name, weight: 1, independent: c.independent, on: true })));
  }, [stage, presets.data]);

  const active = useMemo(() => criteria.filter((c) => c.on && c.weight > 0), [criteria]);
  const total = active.reduce((s, c) => s + c.weight, 0);

  async function createRound() {
    setBusy(true);
    setErr(null);
    try {
      const used = new Set<string>();
      const crit = active.map((c) => {
        let id = slug(c.name);
        while (used.has(id)) id += "-x";
        used.add(id);
        return { id, name: c.name, weight: c.weight, ...(c.independent ? { requiresIndependentEvidence: true } : {}) };
      });
      const rid = `${slug(roundName)}-rubric-${Math.random().toString(36).slice(2, 6)}`;
      await api<Round>("POST", `/api/competitions/${id}/rounds`, {
        roundName, stage, requiredArtifacts: ARTIFACT_TYPES.filter((t) => access[t] === "required"), permittedArtifacts: ARTIFACT_TYPES.filter((t) => access[t] === "permitted"),
        videoSubstitutesDeployment: video, mandatoryTechnologies: techs.filter((t) => t.technology.trim()), evidenceStandard: "",
        rubric: {
          id: rid, name: `${roundName} rubric`, version: 1, totalWeight: total, criteria: crit,
          thresholds: { qualify: (qualifyPct / 100) * total, reject: (rejectPct / 100) * total, minCoverage: coveragePct / 100 },
          mandatoryRejectionRules: [], officialCriteria: false,
        },
      });
      setRoundName("");
      rounds.reload();
    } catch (e) {
      setErr(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const reasonable = rejectPct <= qualifyPct;
  const pts = (pct: number) => ((pct / 100) * total).toFixed(1).replace(/\.0$/, "");
  const nRequired = ARTIFACT_TYPES.filter((t) => access[t] === "required").length;
  const nAllowed = ARTIFACT_TYPES.filter((t) => access[t] === "permitted").length;

  return (
    <div className="wk">
      <PageHead back={{ href: href("evaluator"), label: "Competitions" }} title={comp?.name ?? "Competition"} lede={comp?.description || undefined} />

      <section className="wk-sec" aria-labelledby="rounds-title">
        <div className="wk-sec-head"><h2 id="rounds-title">Rounds</h2></div>
        {rounds.error && <LoadError message={rounds.error} onRetry={rounds.reload} />}
        {rounds.loading && !rounds.data && <Loading>Loading rounds</Loading>}
        {rounds.data?.length === 0 && <Empty>No rounds yet. Create one below.</Empty>}
        <ul className="tiles">
          {rounds.data?.map((r) => (
            <li key={r.id}>
              <a className="tile" href={href("evaluator", "rounds", r.id)}>
                <span className="tile-name">{r.roundName}</span>
                <span className="small muted">{r.stage} · rubric v{r.rubric.version}</span>
                <span className="tile-req">
                  {r.requiredArtifacts.length === 0 ? <span className="small muted">Requires nothing</span> : r.requiredArtifacts.map((a) => <Chip key={a} tone="info">{ARTIFACT_LABEL[a]}</Chip>)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <form className="wk-split rf" onSubmit={(e) => { e.preventDefault(); void createRound(); }}>
        <div className="wk-main">
          <section className="wk-panel">
            <h2>New round</h2>
            <Notice>Stage defaults come from the project proposal. They are starting points: you decide what this round requires. Weights and thresholds below are placeholders you must set.</Notice>
            <div className="grid2">
              <Field label="Round name"><input type="text" value={roundName} onChange={(e) => setRoundName(e.target.value)} /></Field>
              <Field label="Stage">
                <select value={stage} onChange={(e) => setStage(e.target.value)}>
                  {presets.data?.stages.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
            </div>
            {presets.error && <LoadError message={presets.error} onRetry={presets.reload} />}
          </section>

          <section className="wk-panel">
            <h3>Artifacts</h3>
            <p className="small muted">Required: its absence is flagged for a person to review (never penalised automatically). Allowed: read if present. Not allowed: ignored, not read, not scored.</p>
            <ul className="art-list">
              {ARTIFACT_TYPES.map((t) => (
                <li key={t} className="art-row">
                  <span className="art-name">{ARTIFACT_LABEL[t]}</span>
                  <Segmented name={`art-${t}`} label={`${ARTIFACT_LABEL[t]} in this round`} value={access[t] ?? "none"} onChange={(v) => setAccess((a) => ({ ...a, [t]: v }))}
                    options={[{ value: "none", label: "Not allowed" }, { value: "permitted", label: "Allowed" }, { value: "required", label: "Required" }]} />
                </li>
              ))}
            </ul>
            <label className="check"><input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} />A demo video may stand in for a required deployed application</label>
          </section>

          <section className="wk-panel">
            <h3>Scoring criteria</h3>
            <p className="small muted">“Needs independent evidence” means a participant's own documents cannot establish the criterion. Use it for facts about the world, such as whether the problem is real.</p>
            <table className="pick-table">
              <thead><tr><th>Use</th><th>Criterion</th><th>Weight</th><th>Independent evidence</th></tr></thead>
              <tbody>
                {criteria.map((c, i) => (
                  <tr key={c.name}>
                    <td data-label="Use"><label className="tapbox"><input type="checkbox" aria-label={`Use ${c.name}`} checked={c.on} onChange={(e) => setCriteria((l) => l.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} /></label></td>
                    <td data-label="Criterion">{c.name}</td>
                    <td data-label="Weight"><input type="number" min={0.5} step={0.5} aria-label={`Weight of ${c.name}`} value={c.weight} onChange={(e) => setCriteria((l) => l.map((x, j) => (j === i ? { ...x, weight: Number(e.target.value) } : x)))} style={{ maxWidth: 100 }} /></td>
                    <td data-label="Independent evidence"><label className="tapbox"><input type="checkbox" aria-label={`${c.name} needs independent evidence`} checked={c.independent} onChange={(e) => setCriteria((l) => l.map((x, j) => (j === i ? { ...x, independent: e.target.checked } : x)))} /></label></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {criteria.length === 0 && !presets.error && <Empty>{presets.loading ? "Loading the criteria for this stage." : "This stage has no suggested criteria."}</Empty>}
          </section>

          <section className="wk-panel">
            <h3>Thresholds</h3>
            <div className="grid2">
              <Field label="Recommend advancing at (% of total points)" hint="Placeholder value. Applies to evidence-backed points only.">
                <input type="number" min={0} max={100} value={qualifyPct} onChange={(e) => setQualifyPct(Number(e.target.value))} />
              </Field>
              <Field label="Recommend declining below (% of total points)" hint="Placeholder value. Applies even if every unknown criterion scored full marks.">
                <input type="number" min={0} max={100} value={rejectPct} onChange={(e) => setRejectPct(Number(e.target.value))} />
              </Field>
              <Field label="Minimum evidence coverage to advance (%)" hint="Placeholder value.">
                <input type="number" min={0} max={100} value={coveragePct} onChange={(e) => setCoveragePct(Number(e.target.value))} />
              </Field>
            </div>
          </section>

          <section className="wk-panel">
            <h3>Mandatory technologies</h3>
            <p className="small muted">Level 1 declared, 2 integrated in code, 3 shown operating, 4 materially contributes. Reading code alone can reach level 2 at most.</p>
            {techs.length === 0 && <p className="small muted">None. Nothing is held against a participant for a technology the round does not name.</p>}
            {techs.map((t, i) => (
              <div className="grid2" key={i}>
                <Field label="Technology"><input type="text" value={t.technology} onChange={(e) => setTechs((l) => l.map((x, j) => (j === i ? { ...x, technology: e.target.value } : x)))} placeholder="AWS Amplify, Amazon Bedrock, OpenAI…" /></Field>
                <div className="grid2">
                  <Field label="Minimum level"><select value={t.minimumLevel} onChange={(e) => setTechs((l) => l.map((x, j) => (j === i ? { ...x, minimumLevel: Number(e.target.value) } : x)))}>{TECH_LEVELS.map((l) => <option key={l.level} value={l.level}>{l.level} · {l.name}</option>)}</select></Field>
                  <Field label="Affects"><select value={t.effect} onChange={(e) => setTechs((l) => l.map((x, j) => (j === i ? { ...x, effect: e.target.value as "eligibility" | "scoring" | "both" } : x)))}><option value="eligibility">Eligibility</option><option value="scoring">Scoring</option><option value="both">Both</option></select></Field>
                </div>
              </div>
            ))}
            <p><button type="button" className="btn secondary small" onClick={() => setTechs((l) => [...l, { technology: "", minimumLevel: 2, effect: "eligibility" }])}>Add a mandatory technology</button></p>
          </section>
        </div>

        <aside className="wk-side" aria-label="Round summary">
          <div className="wk-panel summary lit">
            <h2>This round</h2>
            {total > 0 ? (
              <>
                <div className="tbar" role="img" aria-label={`Out of ${total} points. Decline below ${pts(rejectPct)}. Advance at ${pts(qualifyPct)}.`}>
                  <div className="tfill" style={{ left: `${Math.min(100, Math.max(0, qualifyPct))}%`, right: 0 }} />
                  <div className="ttick" style={{ left: `${Math.min(100, Math.max(0, rejectPct))}%` }} />
                  <div className="ttick" style={{ left: `${Math.min(100, Math.max(0, qualifyPct))}%` }} />
                </div>
                <div className="tlegend small">
                  <span>Decline below {pts(rejectPct)}</span><span>Advance at {pts(qualifyPct)}</span><span>Out of {total}</span>
                </div>
              </>
            ) : <p className="small muted">Turn on at least one criterion with a weight above 0 to see the thresholds in points.</p>}
            <dl className="sum-list">
              <div><dt>Criteria in use</dt><dd>{active.length}</dd></div>
              <div><dt>Total weight</dt><dd>{total}</dd></div>
              <div><dt>Minimum coverage</dt><dd>{coveragePct}%</dd></div>
              <div><dt>Artifacts</dt><dd>{nRequired} required, {nAllowed} allowed</dd></div>
              <div><dt>Mandatory technologies</dt><dd>{techs.filter((t) => t.technology.trim()).length}</dd></div>
            </dl>
            {!reasonable && <Notice kind="warn">The decline line is above the advance line. Check the two percentages.</Notice>}
            <button className="btn lg" type="submit" disabled={busy || !roundName.trim() || active.length === 0}>{busy ? "Creating…" : "Create round"}</button>
            {err && <Notice kind="error">{err}</Notice>}
          </div>
        </aside>
      </form>
    </div>
  );
}
