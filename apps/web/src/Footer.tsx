import { href } from "./router";
import { LEGAL } from "./legal/config";
import { LogoMark } from "./Logo";

/** Every link goes to a page that exists. Groups follow what the visitor wants to do, not a template. */
export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-grid">
        <div className="footer-about">
          <a className="brand" href={href()}><LogoMark size={30} />ReAmplify</a>
          <p>An AI judge that says unknown when it does not know. It recommends, and a named person decides.</p>
        </div>
        <nav className="footer-group" aria-labelledby="f-use">
          <h2 id="f-use">Use it</h2>
          <ul>
            <li><a href={href("innovator", "problems")}>Innovator mode</a></li>
            <li><a href={href("evaluator")}>Evaluator mode</a></li>
            <li><a href={href("library")}>Shared library</a></li>
            <li><a href={href("sample")}>Recorded sample result</a></li>
            <li><a href={href("guide")}>How to test</a></li>
          </ul>
        </nav>
        <nav className="footer-group" aria-labelledby="f-legal">
          <h2 id="f-legal">Legal</h2>
          <ul>
            <li><a href={href("legal", "privacy")}>Privacy policy</a></li>
            <li><a href={href("legal", "terms")}>Terms and conditions</a></li>
            <li><a href={href("legal", "cookies")}>Cookie policy</a></li>
            <li><a href={href("legal", "ai")}>How AI results work</a></li>
          </ul>
        </nav>
        <nav className="footer-group" aria-labelledby="f-data">
          <h2 id="f-data">Your data</h2>
          <ul>
            <li><a href={href("settings", "cookies")}>Cookie settings</a></li>
            <li><a href={href("settings", "data")}>Export or delete your data</a></li>
          </ul>
        </nav>
      </div>
      <div className="footer-fine">
        <p>
          {LEGAL.product} (working name) by {LEGAL.team}. Open source under the MIT licence. Not affiliated with or endorsed by Amazon Web Services.
        </p>
      </div>
    </footer>
  );
}
