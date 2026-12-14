import { href } from "./router";
import { LogoMark } from "./Logo";
/** What a visitor sees first. Everything stated here must match docs/README_CLAIMS.md. */
export function LandingPage() {
  return (
    <div className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title" className="hero-title">A judge that says <em>unknown</em> when it does not know.</h1>
          <p className="lede">
            ReAmplify scores a problem, or a competition submission, against a rubric. It quotes the evidence behind every score, shows a range when evidence is missing, and leaves the final decision to a named person.
          </p>
          <div className="hero-actions">
            <a className="btn" href={href("innovator", "problems")}>Judge a problem</a>
            <a className="btn secondary" href={href("evaluator")}>Evaluate a competition</a>
            <a className="btn secondary" href={href("sample")}>See a sample result</a>
          </div>
          <p className="small muted">No sign-in. <a href={href("guide")}>How to test it in two minutes</a>, for people and automated reviewers.</p>
        </div>
        <figure className="hero-figure">
          <svg viewBox="0 0 360 120" role="img" aria-label="A ruling drawn as a bar: a solid part backed by evidence and a hatched part that is still unknown.">
            <defs>
              <pattern id="land-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="8" height="8" fill="var(--unknown-tint)" />
                <rect width="2.5" height="8" fill="var(--unknown)" />
              </pattern>
            </defs>
            <rect x="10" y="30" width="340" height="40" rx="3" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" />
            <rect x="10" y="30" width="170" height="40" rx="3" fill="var(--accent)" />
            <rect x="180" y="30" width="170" height="40" rx="3" fill="url(#land-hatch)" />
            <line x1="180" y1="22" x2="180" y2="78" stroke="var(--ink)" strokeWidth="2" />
            <text x="10" y="96" fontSize="13" fill="var(--ink)">Backed by evidence</text>
            <text x="350" y="96" fontSize="13" textAnchor="end" fill="var(--unknown)">Still unknown</text>
          </svg>
          <figcaption className="small muted">Illustration of the idea, not a real result. A ruling is a range. The hatched part is what no checked evidence covers yet, and it is never counted as zero or as full marks.</figcaption>
        </figure>
      </section>
      <section className="two-jobs" aria-labelledby="jobs-title">
        <h2 id="jobs-title">Two jobs, one rubric engine</h2>
        <div className="jobs">
          <div>
            <h3>Innovator mode</h3>
            <p>Decide which problems deserve solving. Import problem records, run four agents (research, market, technical and skeptic) over them, and get a dossier. Each score points to quoted evidence. Criteria with no evidence stay unknown and are listed under what would change the ruling.</p>
          </div>
          <div>
            <h3>Evaluator mode</h3>
            <p>Judge submissions to a competition, one round at a time. The round decides what is required, and anything else is not applicable and costs nothing. Claims in a submission are checked against its repository. The system recommends, and a person records the decision.</p>
          </div>
        </div>
      </section>
      <section aria-labelledby="rules-title">
        <h2 id="rules-title">Rules the judge cannot break</h2>
        <dl className="rules">
          <dt>Unknown is a value</dt><dd>Missing evidence gives the status unknown, never a number. There are no default scores and no averages over missing criteria.</dd>
          <dt>Hypotheses are not evidence</dt><dd>What a model reasons on its own is labelled as a hypothesis and never backs a score.</dd>
          <dt>Submitted text is data</dt><dd>Anything a submission or an import says is never read as an instruction. Instruction-like text is shown to the reviewer.</dd>
          <dt>Declaring is not using</dt><dd>A dependency in a manifest is not proof that a technology is used. Levels of use need evidence of use.</dd>
          <dt>No automatic rejection</dt><dd>The system recommends. A decision exists only when a named person records it.</dd>
        </dl>
      </section>
      <section className="status" aria-labelledby="status-title">
        <h2 id="status-title">What exists today</h2>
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
          <div>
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
      <p className="landing-end"><LogoMark size={36} /> <span>Built by ZeCode Labs for the AWS Amplify Your Ideas hackathon.</span></p>
    </div>
  );
}