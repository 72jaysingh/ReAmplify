import { useEffect, useRef } from "react";
import labHtml from "./ui-pages/lab.html?raw";
import sampleHtml from "./ui-pages/sample.html?raw";
import evaluatorHtml from "./ui-pages/evaluator.html?raw";
import innovatorHtml from "./ui-pages/innovator.html?raw";
import { api, workspaceHeaders } from "./api";

/**
 * Renders a page of the owner's UI export (ui/dist, ported by scripts/port-ui.mjs) inside a shadow root.
 * The shadow root keeps the design's class names and styles exactly as written: the app's styles cannot reach in and the page's cannot
 * leak out. The page's own script (public/ui/<page>.js) runs against that root and is stopped when the page goes away.
 */
const PAGES = { lab: labHtml, sample: sampleHtml, evaluator: evaluatorHtml, innovator: innovatorHtml } as const;
export type UiPageName = keyof typeof PAGES;
/** The stylesheets each page of the export links, in its order (ui = the export's sample.css, shared by every page). */
const SHEETS: Record<UiPageName, string[]> = { lab: ["ui", "lab", "switch"], sample: ["ui"], evaluator: ["ui", "innovator", "evaluator", "switch"], innovator: ["ui", "innovator", "switch"] };

type Mount = (root: ShadowRoot) => () => void;
declare global {
  interface Window {
    ReAmplifyUI?: Record<string, Mount>;
    /** The app's API helper, for page scripts: sends the workspace header and turns a failed response into an Error with the server's message. */
    ReAmplifyApi?: typeof api;
    ReAmplifyHeaders?: typeof workspaceHeaders;
    /** Reads the text of a Word or PDF file in the browser, with the app's extractor. */
    ReAmplifyExtract?: (file: File) => Promise<{ text: string }>;
  }
}

window.ReAmplifyApi = api;
window.ReAmplifyHeaders = workspaceHeaders;
window.ReAmplifyExtract = async (file) => (await import("./extract")).extractFromFile(file);
const loaded = new Map<string, Promise<void>>();
function loadScript(name: string): Promise<void> {
  if (window.ReAmplifyUI?.[name]) return Promise.resolve();
  let p = loaded.get(name);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `/ui/${name}.js`;
      s.async = true;
      s.onload = () => (window.ReAmplifyUI?.[name] ? resolve() : reject(new Error(`ui script ${name} did not register`)));
      s.onerror = () => { loaded.delete(name); reject(new Error(`could not load ui script ${name}`)); };
      document.head.append(s);
    });
    loaded.set(name, p);
  }
  return p;
}

export function UiPage({ page }: { page: UiPageName }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    const sheets = SHEETS[page].map((n) => `<link rel="stylesheet" href="/ui/${n}.css">`).join("");
    root.innerHTML = sheets + PAGES[page];
    // Only some pages of the export carry the split "View sample" button.
    const hasSwitch = root.querySelector(".sample-switch") !== null;
    let stops: (() => void)[] = [];
    let cancelled = false;
    // In-page links (#top, #workspace) scroll within the page; the address belongs to the app's router.
    const onClick = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.("a[href^='#']") as HTMLAnchorElement | null;
      const href = a?.getAttribute("href") ?? "";
      if (!a || href.startsWith("#/")) return;
      e.preventDefault();
      const target = href === "#top" ? null : root.getElementById(href.slice(1));
      const smooth = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      if (target) { target.scrollIntoView({ behavior: smooth, block: "start" }); if (target.tabIndex < 0) target.setAttribute("tabindex", "-1"); target.focus({ preventScroll: true }); }
      else window.scrollTo({ top: 0, behavior: smooth });
    };
    root.addEventListener("click", onClick);
    // the page's scripts measure layout, so they start once its styles have loaded
    const links = [...root.querySelectorAll("link[rel=stylesheet]")] as HTMLLinkElement[];
    const styled = Promise.all(links.map((l) => (l.sheet ? Promise.resolve() : new Promise<void>((r) => { l.addEventListener("load", () => r(), { once: true }); l.addEventListener("error", () => r(), { once: true }); }))));
    void styled
      .then(() => Promise.all([loadScript(page), ...(hasSwitch ? [loadScript("switch")] : [])]))
      .then(() => {
        if (cancelled) return;
        stops = [window.ReAmplifyUI![page]!(root), ...(hasSwitch ? [window.ReAmplifyUI!.switch!(root)] : [])];
      })
      .catch((e: unknown) => console.warn(e));
    window.scrollTo(0, 0);
    return () => {
      cancelled = true;
      root.removeEventListener("click", onClick);
      stops.forEach((s) => { try { s(); } catch { /* the page is going away */ } });
      root.innerHTML = "";
    };
  }, [page]);
  return <div className="ui-host" ref={host} />;
}
