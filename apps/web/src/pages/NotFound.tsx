import { href } from "../router";
import { PageHead } from "../ui";
import { ParticleLogo } from "../Landing";
/** Shown for an address the app does not have, so a mistyped link does not land on some other page. */
export function NotFoundPage() {
  return (
    <div className="wk nf">
      <div className="nf-text">
        <PageHead title="That page does not exist" lede="The address may be mistyped or from an older version. These pages do exist:" />
        <div className="row nf-links">
          <a className="btn" href={href()}>Home</a>
          <a className="btn secondary" href={href("innovator", "problems")}>Innovator mode</a>
          <a className="btn secondary" href={href("evaluator")}>Evaluator mode</a>
          <a className="btn secondary" href={href("library")}>Shared library</a>
          <a className="btn secondary" href={href("guide")}>How to test</a>
        </div>
      </div>
      <ParticleLogo size={300} />
    </div>
  );
}
