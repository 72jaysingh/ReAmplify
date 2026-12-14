import { useEffect } from "react";
import { href, useRoute } from "./router";
import { Notice, useAsync } from "./ui";
import { api } from "./api";
import { DossierPage, ProblemDetailPage, ProblemsPage } from "./pages/Problems";
import { CompetitionPage, CompetitionsPage } from "./pages/Competitions";
import { RoundPage } from "./pages/Round";
import { EvaluationPage } from "./pages/Evaluation";
import { CookieBanner } from "./CookieBanner";
import { Footer } from "./Footer";
import { CookieSettingsPage } from "./pages/CookieSettings";
import { DataPage } from "./pages/DataPage";
import { PrivacyPage } from "./legal/PrivacyPage";
import { TermsPage } from "./legal/TermsPage";
import { CookiePolicyPage } from "./legal/CookiePolicyPage";
import { AiUsePage } from "./legal/AiUsePage";
import { LandingPage } from "./Landing";
import { LibraryPage } from "./pages/Library";
import { SamplePage } from "./pages/Sample";
import { GuidePage } from "./pages/Guide";
import { LogoMark } from "./Logo";

interface Health { modelConfigured: boolean; model: string | null; authentication: string; webSearch: string }

export function App() {
  const route = useRoute();
  const health = useAsync(() => api<Health>("GET", "/api/health"), []);
  const area = route[0];
  const mode = area === "evaluator" ? "evaluator" : area === "innovator" ? "innovator" : null;
  const section = route[1] ?? "";

  useEffect(() => {
    document.title = `${mode === "evaluator" ? "Evaluator" : mode === "innovator" ? "Innovator" : area === "legal" ? "Legal" : area === "settings" ? "Settings" : area === "library" ? "Shared library" : area === "sample" ? "Sample result" : area === "guide" ? "How to test" : "Judge problems and submissions"} · ReAmplify`;
  }, [mode, area]);

  let page;
  if (!area) {
    page = <LandingPage />;
  } else if (area === "legal") {
    page = section === "terms" ? <TermsPage /> : section === "cookies" ? <CookiePolicyPage /> : section === "ai" ? <AiUsePage /> : <PrivacyPage />;
  } else if (area === "sample") {
    page = <SamplePage />;
  } else if (area === "guide") {
    page = <GuidePage />;
  } else if (area === "library") {
    page = <LibraryPage />;
  } else if (area === "settings") {
    page = section === "data" ? <DataPage /> : <CookieSettingsPage />;
  } else if (mode === "innovator") {
    if (section === "problems" && route[2]) page = <ProblemDetailPage id={route[2]} />;
    else if (section === "problems") page = <ProblemsPage />;
    else if (section === "dossier" && route[2]) page = <DossierPage id={route[2]} />;
    else page = <ProblemsPage />;
  } else if (section === "competitions" && route[2]) page = <CompetitionPage id={route[2]} />;
  else if (section === "rounds" && route[2]) page = <RoundPage id={route[2]} />;
  else if (section === "evaluations" && route[2]) page = <EvaluationPage id={route[2]} />;
  else page = <CompetitionsPage />;

  return (
    <>
      <CookieBanner />
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="masthead">
        <div className="masthead-inner">
          <a className="brand" href={href()}><LogoMark size={30} />ReAmplify<small>working name</small></a>
          <nav className="tabs" aria-label="Mode">
            <a className="tab" href={href("innovator", "problems")} aria-current={mode === "innovator" ? "page" : undefined}>Innovator</a>
            <a className="tab" href={href("evaluator")} aria-current={mode === "evaluator" ? "page" : undefined}>Evaluator</a>
            <a className="tab" href={href("library")} aria-current={area === "library" ? "page" : undefined}>Library</a>
          </nav>
        </div>
      </header>
      <main className="page" id="main" tabIndex={-1}>
        {health.data && !health.data.modelConfigured && <Notice kind="warn">No language model is configured, so investigations and evaluations cannot run. Importing and browsing still work.</Notice>}
        {health.error && <Notice kind="error">{health.error}</Notice>}
        {page}
      </main>
      <Footer />
    </>
  );
}
