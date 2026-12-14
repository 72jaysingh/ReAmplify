import { href } from "./router";
import { LEGAL } from "./legal/config";

export function Footer() {
  return (
    <footer className="site-footer">
      <nav aria-label="Legal and settings">
        <a href={href("legal", "privacy")}>Privacy policy</a>
        <a href={href("legal", "terms")}>Terms and conditions</a>
        <a href={href("legal", "cookies")}>Cookie policy</a>
        <a href={href("legal", "ai")}>How AI results work</a>
        <a href={href("settings", "cookies")}>Cookie settings</a>
        <a href={href("settings", "data")}>Your data</a>
        <a href={href("library")}>Shared library</a>
        <a href={href("guide")}>How to test</a>
      </nav>
      <p className="small muted">
        {LEGAL.product} (working name) by {LEGAL.team}. Open source under the MIT licence. Not affiliated with or endorsed by Amazon Web Services.
      </p>
    </footer>
  );
}
