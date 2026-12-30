import { useEffect, useRef } from "react";
import headerHtml from "./ui-pages/site-header.html?raw";
import footerHtml from "./ui-pages/site-footer.html?raw";
import { loadScript, stylesLoaded } from "./uiScripts";
/**
 * The one site header and footer. Every page uses these: the landing, the pages ported from the owner's UI export, and the app's own pages.
 * The markup is the export's (site-header.html, site-footer.html, written by scripts/port-ui.mjs); the styles are the export's ui.css and
 * switch.css. A ported page gets them inside its own shadow root, so its background and layout stay as designed; the landing and the app's
 * pages get them in a standalone shadow root (SiteHeader, SiteFooter, mountStandalone).
 */
const fragment = (html: string) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
const onLanding = () => location.hash === "" || location.hash === "#" || location.hash === "#/";
const behavior = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
function scrollToHow() {
  const t = document.getElementById("how");
  if (t) window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - 32, behavior: behavior() });
}
/**
 * After switching to the landing, its sections are still being laid out (fonts, effects), so a fixed delay can scroll to the wrong place.
 * This waits until the section's position has held still for three frames (at most 4 seconds), scrolls, then corrects once if it moved.
 */
function scrollToHowWhenReady() {
  const started = performance.now();
  let last = NaN, still = 0;
  const tick = () => {
    const t = document.getElementById("how");
    const y = t ? t.getBoundingClientRect().top + window.scrollY : NaN;
    still = t && Math.abs(y - last) < 1 ? still + 1 : 0;
    last = y;
    if (still >= 3 || (t && performance.now() - started > 4000)) {
      window.scrollTo({ top: y - 32, behavior: "auto" });
      window.setTimeout(() => { const n = document.getElementById("how"); if (n && Math.abs(n.getBoundingClientRect().top - 32) > 4) scrollToHow(); }, 700);
      return;
    }
    if (performance.now() - started < 6000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
/** The nav item for the current address. The Live Lab sits under Evaluator, as in the design. */
function currentHref(): string | null {
  const h = location.hash;
  if (/^#\/innovator/.test(h)) return "#/innovator/problems";
  if (/^#\/(evaluator|lab)/.test(h)) return "#/evaluator";
  if (/^#\/library/.test(h)) return "#/library";
  if (/^#\/guide/.test(h)) return "#/guide";
  return null;
}
/** Puts the site header into root, before `before` (or first), and wires it: current page, phone menu, How it works, split View sample button. */
export function attachHeader(root: ShadowRoot, before: Node | null = null): () => void {
  const header = fragment(headerHtml);
  root.insertBefore(header, before ?? [...root.children].find((c) => c.tagName !== "LINK") ?? null);
  const nav = header.querySelector<HTMLElement>("#nav")!;
  const menu = header.querySelector<HTMLButtonElement>("#menu")!;
  const offs: (() => void)[] = [];
  const on = <K extends keyof DocumentEventMap>(t: Document | Window, k: K, f: (e: DocumentEventMap[K]) => void, o?: boolean) => { t.addEventListener(k, f as EventListener, o); offs.push(() => t.removeEventListener(k, f as EventListener, o)); };
  const mark = () => { const cur = currentHref(); nav.querySelectorAll("a").forEach((a) => (a.getAttribute("href") === cur ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))); };
  mark();
  on(window, "hashchange" as keyof DocumentEventMap, mark);
  const setMenu = (open: boolean) => { nav.classList.toggle("open", open); menu.setAttribute("aria-expanded", String(open)); };
  menu.onclick = () => setMenu(!nav.classList.contains("open"));
  on(document, "click", (e) => { if (!e.composedPath().includes(header)) setMenu(false); });
  on(document, "keydown", (e) => { if (e.key === "Escape") setMenu(false); });
  nav.addEventListener("click", (e) => {
    setMenu(false);
    const a = (e.target as Element).closest("a");
    if (a?.textContent === "How it works") {
      e.preventDefault();
      if (onLanding()) scrollToHow();
      else { location.hash = "#/"; scrollToHowWhenReady(); }
    }
  });
  header.querySelector<HTMLAnchorElement>(".brand")!.addEventListener("click", (e) => { if (onLanding()) { e.preventDefault(); window.scrollTo({ top: 0, behavior: behavior() }); } });
  let stopSwitch: (() => void) | undefined;
  let dead = false;
  void loadScript("switch").then(() => { if (!dead) stopSwitch = window.ReAmplifyUI!.switch!(root); }, (e: unknown) => console.warn(e));
  return () => { dead = true; offs.forEach((f) => f()); try { stopSwitch?.(); } catch { /* going away */ } header.remove(); };
}
/** Puts the site footer at the end of root and wires its spotlight and Back to top link. */
export function attachFooter(root: ShadowRoot): () => void {
  const footer = fragment(footerHtml);
  root.append(footer);
  const signature = footer.querySelector<SVGSVGElement>(".signature");
  const sheen = footer.querySelector("#sheen");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  if (signature && sheen) {
    // The wider spotlight: the gradient is stretched 2.2 times vertically, so the pointer's height is divided by 2.2 (owner's change, 2026-12-25).
    signature.addEventListener("pointermove", (e) => { if (reduce.matches) return; const b = signature.getBoundingClientRect(); sheen.setAttribute("cx", String((e.clientX - b.left) / b.width)); sheen.setAttribute("cy", String((e.clientY - b.top) / b.height / 2.2)); });
    signature.addEventListener("pointerleave", () => { sheen.setAttribute("cx", ".5"); sheen.setAttribute("cy", "0.2273"); });
  }
  // The Operator page, for the people who run this ReAmplify (worker settings such as the YouTube cookies). Deliberately quiet.
  const fine = footer.querySelector("footer > small > span");
  if (fine) { const a = document.createElement("a"); a.href = "#/operator"; a.textContent = "Operator"; a.style.color = "inherit"; fine.append(" · ", a); }
  footer.querySelectorAll<HTMLAnchorElement>('a[href="#top"]').forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: behavior() }); }));
  footer.querySelectorAll<HTMLAnchorElement>(".brand").forEach((a) => a.addEventListener("click", (e) => { if (onLanding()) { e.preventDefault(); window.scrollTo({ top: 0, behavior: behavior() }); } }));
  return () => footer.remove();
}
/** A standalone header or footer: its own shadow root on the element, with the export's styles and a transparent background. */
export function mountStandalone(el: HTMLElement, part: "header" | "footer"): () => void {
  el.classList.add(part === "header" ? "rx-site-header" : "rx-site-footer");
  const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
  root.innerHTML = ["ui", "switch", "site"].map((n) => `<link rel="stylesheet" href="/ui/${n}.css">`).join("");
  // Hidden at the height it will have until its styles load, so the unstyled links never show and the page below does not jump.
  const held = part === "header" ? "display:block;height:84px;overflow:hidden;visibility:hidden" : "display:block;height:0;overflow:hidden;visibility:hidden";
  el.style.cssText = held;
  const release = () => { if (!dead) el.style.cssText = ""; };
  const safety = window.setTimeout(release, 4000);
  let stop: (() => void) | undefined;
  let dead = false;
  // The header's split button measures the nav, so it is wired once the styles have loaded. The markup is in place at once.
  if (part === "header") stop = attachHeader(root);
  else stop = attachFooter(root);
  void stylesLoaded(root).then(() => { release(); if (!dead) window.dispatchEvent(new Event("resize")); });
  return () => { dead = true; window.clearTimeout(safety); stop?.(); root.innerHTML = ""; };
}
export function SiteHeader() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? mountStandalone(ref.current, "header") : undefined), []);
  return <div ref={ref} />;
}
export function SiteFooter() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? mountStandalone(ref.current, "footer") : undefined), []);
  return <div ref={ref} />;
}
