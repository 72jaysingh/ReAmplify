import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { href, useRoute } from "./router";
import { Notice, useAsync } from "./ui";
import { api } from "./api";
import { DossierPage, ProblemDetailPage, ProblemsPage } from "./pages/Problems";
import { CompetitionPage, CompetitionsPage } from "./pages/Competitions";
import { UiPage } from "./UiPage";
import { RoundPage } from "./pages/Round";
import { EvaluationPage } from "./pages/Evaluation";
import { Footer } from "./Footer";
import { DataPage } from "./pages/DataPage";
import { PrivacyPage } from "./legal/PrivacyPage";
import { TermsPage } from "./legal/TermsPage";
import { AiUsePage } from "./legal/AiUsePage";
import { LandingPage } from "./Landing";
import { LibraryPage } from "./pages/Library";
import { GuidePage } from "./pages/Guide";
import { NotFoundPage } from "./pages/NotFound";
import { BrandLockup } from "./Logo";
import { SampleSwitch } from "./SampleSwitch";

interface Health { modelConfigured: boolean; model: string | null; authentication: string; webSearch: string }

/** A glass pill that sits behind the current tab and glides to the next one when the page changes. It is decoration: the tab itself still carries aria-current. */
function useTabPill(key: string) {
  const nav = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number; glide: boolean } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = nav.current;
      const cur = el?.querySelector<HTMLElement>('[aria-current="page"]');
      setPill((prev) => (cur ? { x: cur.offsetLeft, w: cur.offsetWidth, glide: prev !== null } : null));
    };
    place();
    window.addEventListener("resize", place);
    void document.fonts?.ready.then(place);
    return () => window.removeEventListener("resize", place);
  }, [key]);
  return { nav, pill };
}

export function App() {
  const route = useRoute();
  const health = useAsync(() => api<Health>("GET", "/api/health"), []);
  const area = route[0];
  const mode = area === "evaluator" ? "evaluator" : area === "innovator" ? "innovator" : null;
  const section = route[1] ?? "";
  const knownArea = !area || mode !== null || ["legal", "settings", "library", "sample", "guide", "lab"].includes(area);
  /** Pages from the owner's UI export bring their own header and footer, like the landing page. */
  const uiPage = area === "lab" || (mode === "evaluator" && section === "lab") ? "lab" as const
    : area === "sample" ? "sample" as const
    : mode === "evaluator" && !section ? "evaluator" as const
    : mode === "innovator" && (!section || section === "problems") && !route[2] ? "innovator" as const
    : null;
  const designPage = uiPage !== null;
  const { nav: navRef, pill } = useTabPill(`${mode ?? ""}|${area ?? ""}`);
  // On the landing page the header is see-through over the hero and gets its background once the page has moved.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  useEffect(() => {
    document.title = `${!knownArea ? "Page not found" : uiPage === "lab" ? "Live Evaluation Lab" : area === "sample" ? "Sample result" : mode === "evaluator" ? "Evaluator" : mode === "innovator" ? "Innovator" : area === "legal" ? "Legal" : area === "settings" ? "Settings" : area === "library" ? "Shared library" : area === "sample" ? "Sample result" : area === "guide" ? "How to test" : "Judge problems and submissions"} · ReAmplify`;
  }, [mode, area, knownArea, uiPage]);

  let page;
  if (!area) {
    page = <LandingPage />;
  } else if (uiPage) {
    page = <UiPage key={uiPage} page={uiPage} />;
  } else if (area === "legal") {
    page = section === "terms" ? <TermsPage /> : section === "ai" ? <AiUsePage /> : <PrivacyPage />;
  } else if (area === "guide") {
    page = <GuidePage />;
  } else if (area === "library") {
    page = <LibraryPage />;
  } else if (area === "settings") {
    page = <DataPage />;
  } else if (mode === "innovator") {
    if (section === "problems" && route[2]) page = <ProblemDetailPage id={route[2]} />;
    else if (section === "problems") page = <ProblemsPage />;
    else if (section === "dossier" && route[2]) page = <DossierPage id={route[2]} />;
    else page = <ProblemsPage />;
  } else if (mode === "evaluator" && section === "competitions" && route[2]) page = <CompetitionPage id={route[2]} />;
  else if (mode === "evaluator" && section === "rounds" && route[2]) page = <RoundPage id={route[2]} />;
  else if (mode === "evaluator" && section === "evaluations" && route[2]) page = <EvaluationPage id={route[2]} />;
  else if (mode === "evaluator") page = <CompetitionsPage />;
  else page = <NotFoundPage />;

  if (!area || designPage) {
    return (
      <>
        <a className="skip-link" href="#main">Skip to content</a>
        <main id="main" tabIndex={-1}>{page}</main>
      </>
    );
  }
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className={area || scrolled ? "masthead solid" : "masthead"}>
        <div className="masthead-inner">
          <a className="brand" href={href()}><BrandLockup height={30} /></a>
          <nav className="tabs" aria-label="Mode" ref={navRef}>
            <span className="tabs-shape" aria-hidden="true" />
            {pill && <span className={pill.glide ? "tab-pill glide" : "tab-pill"} aria-hidden="true" style={{ transform: `translateX(${pill.x}px)`, width: pill.w }} />}
            <a className="tab" href={href("innovator", "problems")} aria-current={mode === "innovator" ? "page" : undefined}>Innovator</a>
            <a className="tab" href={href("evaluator")} aria-current={mode === "evaluator" ? "page" : undefined}>Evaluator</a>
            <a className="tab" href={href("library")} aria-current={area === "library" ? "page" : undefined}>Library</a>
            <a className="tab" href={href("guide")} aria-current={area === "guide" ? "page" : undefined}>How to test</a>
          </nav>
          <div className="masthead-end">
            <SampleSwitch />
          </div>
        </div>
      </header>
      <main className={area ? "page" : "page page-wide"} id="main" tabIndex={-1}>
        {health.data && !health.data.modelConfigured && <Notice kind="warn">No language model is configured, so investigations and evaluations cannot run. Importing and browsing still work.</Notice>}
        {health.error && <Notice kind="error">{health.error}</Notice>}
        {page}
      </main>
      <Footer />
    </>
  );
}
