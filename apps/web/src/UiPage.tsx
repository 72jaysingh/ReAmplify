import { useEffect, useRef, useState } from "react";
import { Skeleton } from "./Skeleton";
import labHtml from "./ui-pages/lab.html?raw";
import evaluatorHtml from "./ui-pages/evaluator.html?raw";
import innovatorHtml from "./ui-pages/innovator.html?raw";
import reportHtml from "./ui-pages/report.html?raw";
import privacyHtml from "./ui-pages/privacy.html?raw";
import termsHtml from "./ui-pages/terms.html?raw";
import aiHtml from "./ui-pages/ai.html?raw";
import dataHtml from "./ui-pages/data.html?raw";
import guideHtml from "./ui-pages/guide.html?raw";
import libraryHtml from "./ui-pages/library.html?raw";
import { loadScript, stylesLoaded } from "./uiScripts";
import { attachFooter, attachHeader } from "./siteChrome";

/**
 * Renders a page of the owner's UI export (ui/dist, ported by scripts/port-ui.mjs) inside a shadow root.
 * The shadow root keeps the design's class names and styles exactly as written: the app's styles cannot reach in and the page's cannot
 * leak out. The page's own script (public/ui/<page>.js) runs against that root and is stopped when the page goes away.
 * The site header and footer are the shared ones (siteChrome.tsx), put into the page's root so they sit on its background.
 */
const PAGES = { lab: labHtml, evaluator: evaluatorHtml, innovator: innovatorHtml, report: reportHtml, privacy: privacyHtml, terms: termsHtml, ai: aiHtml, data: dataHtml, guide: guideHtml, library: libraryHtml } as const;
export type UiPageName = keyof typeof PAGES;
/** The stylesheets each page of the export links, in its order (ui = the export's sample.css, shared by every page; switch = the header's split button). */
const SHEETS: Record<UiPageName, string[]> = { lab: ["ui", "lab", "switch"], evaluator: ["ui", "innovator", "evaluator", "switch"], innovator: ["ui", "innovator", "switch"], report: ["ui", "report", "switch"],
  privacy: ["ui", "privacy", "switch"], terms: ["ui", "terms", "switch"], ai: ["ui", "ai", "switch"], data: ["ui", "data", "switch"], guide: ["ui", "guide", "switch"], library: ["ui", "library", "switch"] };
/** Which problem report the report page shows. It is the only place a report is drawn: the sample, an investigation, an evaluation. */
export type ReportSource = { source: "sample" } | { source: "dossier"; id: string } | { source: "evaluation"; id: string; embedded?: boolean };

/** `report` is handed to the page script as data-source, data-id and data-embedded on the host. Embedded, the page has no header or footer. */
export function UiPage({ page, report }: { page: UiPageName; report?: ReportSource }) {
  const source = report?.source ?? "";
  const id = report && "id" in report ? report.id : "";
  const embedded = Boolean(report && "embedded" in report && report.embedded);
  const host = useRef<HTMLDivElement>(null);
  // The page stays hidden, and a skeleton shows in its place, until its styles have loaded: no unstyled flash.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    setReady(false);
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    for (const [k, v] of [["source", source], ["id", id], ["embedded", embedded ? "1" : ""]] as const) { if (v) el.dataset[k] = v; else delete el.dataset[k]; }
    root.innerHTML = SHEETS[page].map((n) => `<link rel="stylesheet" href="/ui/${n}.css">`).join("") + PAGES[page];
    const chrome = embedded ? [] : [attachHeader(root), attachFooter(root)];
    let stop: (() => void) | undefined;
    let cancelled = false;
    // In-page links (#overview, #criteria) scroll within the page; the address belongs to the app's router.
    const onClick = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.("a[href^='#']") as HTMLAnchorElement | null;
      const href = a?.getAttribute("href") ?? "";
      if (!a || href.startsWith("#/") || href === "#top") return;
      e.preventDefault();
      const target = root.getElementById(href.slice(1));
      const smooth = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      if (target) { target.scrollIntoView({ behavior: smooth, block: "start" }); if (target.tabIndex < 0) target.setAttribute("tabindex", "-1"); target.focus({ preventScroll: true }); }
    };
    root.addEventListener("click", onClick);
    // the page's script measures layout, so it starts once its styles have loaded
    const reveal = window.setTimeout(() => { if (!cancelled) setReady(true); }, 4000); // a failed stylesheet must not hold the page back
    void stylesLoaded(root)
      .then(() => { if (!cancelled) setReady(true); })
      .then(() => loadScript(page))
      .then(() => { if (!cancelled) stop = window.ReAmplifyUI![page]!(root); window.dispatchEvent(new Event("resize")); })
      .catch((e: unknown) => console.warn(e));
    if (!embedded) window.scrollTo(0, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(reveal);
      root.removeEventListener("click", onClick);
      try { stop?.(); } catch { /* the page is going away */ }
      chrome.forEach((f) => f());
      root.innerHTML = "";
    };
  }, [page, source, id, embedded]);
  return (
    <>
      {!ready && <Skeleton />}
      <div className={ready ? "ui-host" : "ui-host ui-loading"} ref={host} />
    </>
  );
}
