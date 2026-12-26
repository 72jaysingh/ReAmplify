import { useEffect, useRef } from "react";
import markup from "./landing/landing.html?raw";
import "./landing/landing.css";
import { mountStandalone } from "./siteChrome";

/**
 * The home page. The markup, styles and effects come from the standalone "new landing" design, ported whole:
 * the markup is plain HTML, the styles are scoped under .lp, and the effects (WebGL ribbon,
 * layer stack, scroll-driven constellation, particle logo) live in /landing/landing-effects.js, a plain script because the
 * content security policy only allows scripts from this site.
 *
 * The numbers in the recorded review on this page are checked against the recorded sample by landing.test.ts.
 */

interface LandingEffects {
  mount(root: HTMLElement): () => void;
  mountParticles(root: HTMLElement): () => void;
}
declare global {
  interface Window {
    ReAmplifyLanding?: LandingEffects;
  }
}

let loading: Promise<LandingEffects> | null = null;
function loadEffects(): Promise<LandingEffects> {
  if (window.ReAmplifyLanding) return Promise.resolve(window.ReAmplifyLanding);
  loading ??= new Promise<LandingEffects>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/landing/landing-effects.js";
    s.async = true;
    s.onload = () => (window.ReAmplifyLanding ? resolve(window.ReAmplifyLanding) : reject(new Error("landing effects did not register")));
    s.onerror = () => {
      loading = null;
      reject(new Error("could not load the landing effects"));
    };
    document.head.append(s);
  });
  return loading;
}

/** Runs an effect from the landing script on a container, and puts the original markup back when the page goes away. */
function useEffects(ref: React.RefObject<HTMLDivElement | null>, html: string, pick: (fx: LandingEffects) => (root: HTMLElement) => () => void) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    loadEffects().then(
      (fx) => {
        if (!cancelled) stop = pick(fx)(root);
      },
      // The page still reads and its links still work without the effects. The plain logo image stays visible.
      (e) => console.warn(e),
    );
    return () => {
      cancelled = true;
      stop?.();
      root.innerHTML = html;
    };
    // pick is a fixed selector for each caller
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html]);
}

export function LandingPage() {
  const ref = useRef<HTMLDivElement>(null);
  useEffects(ref, markup, (fx) => fx.mount);
  // The shared site header and footer (siteChrome.tsx), where the landing's own copies used to be: first in the intro, last on the page.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const head = document.createElement("div");
    const foot = document.createElement("div");
    (root.querySelector(".lp-intro") ?? root).prepend(head);
    root.append(foot);
    const stops = [mountStandalone(head, "header"), mountStandalone(foot, "footer")];
    return () => { stops.forEach((s) => s()); head.remove(); foot.remove(); };
  }, []);
  return <div className="lp" ref={ref} dangerouslySetInnerHTML={{ __html: markup }} />;
}

const PARTICLES =
  '<button id="particles" aria-label="ReAmplify logo. Drag or use arrow keys to rotate. Press to replay."><img src="/brand/logo-mark.svg" alt=""><canvas aria-hidden="true"></canvas><span>↔ &nbsp; Drag to rotate</span></button>';

/** The logo drawn in particles, as at the bottom of the home page. Without WebGL or the script it shows the flat logo. */
export function ParticleLogo({ size = 320 }: { size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffects(ref, PARTICLES, (fx) => fx.mountParticles);
  return <div className="lp lp-solo" style={{ width: size, maxWidth: "100%" }} ref={ref} dangerouslySetInnerHTML={{ __html: PARTICLES }} />;
}
