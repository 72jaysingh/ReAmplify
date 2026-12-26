import { useEffect } from "react";
import { useRoute } from "./router";
import { Notice, useAsync } from "./ui";
import { api } from "./api";
import { CompetitionPage } from "./pages/Competitions";
import { UiPage, type ReportSource } from "./UiPage";
import { RoundPage } from "./pages/Round";
import { EvaluationPage } from "./pages/Evaluation";
import { DataPage } from "./pages/DataPage";
import { PrivacyPage } from "./legal/PrivacyPage";
import { TermsPage } from "./legal/TermsPage";
import { AiUsePage } from "./legal/AiUsePage";
import { LandingPage } from "./Landing";
import { LibraryPage } from "./pages/Library";
import { GuidePage } from "./pages/Guide";
import { NotFoundPage } from "./pages/NotFound";
import { SiteFooter, SiteHeader } from "./siteChrome";

interface Health { modelConfigured: boolean; model: string | null; authentication: string; webSearch: string }

export function App() {
  const route = useRoute();
  const health = useAsync(() => api<Health>("GET", "/api/health"), []);
  const area = route[0];
  const mode = area === "evaluator" ? "evaluator" : area === "innovator" ? "innovator" : null;
  const section = route[1] ?? "";
  const knownArea = !area || mode !== null || ["legal", "settings", "library", "sample", "guide", "lab"].includes(area);
  // One page per thing: the Innovator page holds every problem (a problem's address opens it there), and the report page draws every report.
  const uiPage = area === "lab" || (mode === "evaluator" && section === "lab") ? "lab" as const
    : area === "sample" || (mode === "innovator" && section === "dossier" && route[2]) ? "report" as const
    : mode === "evaluator" && !section ? "evaluator" as const
    : mode === "innovator" ? "innovator" as const
    : null;
  const report: ReportSource | undefined = area === "sample" ? { source: "sample" } : uiPage === "report" && route[2] ? { source: "dossier", id: route[2] } : undefined;
  const designPage = uiPage !== null;

  useEffect(() => {
    document.title = `${!knownArea ? "Page not found" : uiPage === "lab" ? "Live Evaluation Lab" : area === "sample" ? "Sample result" : uiPage === "report" ? "Investigation result" : mode === "evaluator" ? "Evaluator" : mode === "innovator" ? "Innovator" : area === "legal" ? "Legal" : area === "settings" ? "Settings" : area === "library" ? "Shared library" : area === "sample" ? "Sample result" : area === "guide" ? "How to test" : "Judge problems and submissions"} · ReAmplify`;
  }, [mode, area, knownArea, uiPage]);

  let page;
  if (!area) {
    page = <LandingPage />;
  } else if (uiPage) {
    page = <UiPage key={uiPage} page={uiPage} {...(report ? { report } : {})} />;
  } else if (area === "legal") {
    page = section === "terms" ? <TermsPage /> : section === "ai" ? <AiUsePage /> : <PrivacyPage />;
  } else if (area === "guide") {
    page = <GuidePage />;
  } else if (area === "library") {
    page = <LibraryPage />;
  } else if (area === "settings") {
    page = <DataPage />;
  } else if (mode === "evaluator" && section === "competitions" && route[2]) page = <CompetitionPage id={route[2]} />;

  else if (mode === "evaluator" && section === "rounds" && route[2]) page = <RoundPage id={route[2]} />;
  else if (mode === "evaluator" && section === "evaluations" && route[2]) page = <EvaluationPage id={route[2]} />;
  else page = <NotFoundPage />;

  if (!area || designPage) {
    return (
      <>
        <a className="skip-link" href="#main">Skip to content</a>
        <main id="main" tabIndex={-1}>{page}</main>
      </>
    );
  }
  // The app's own pages: the shared site header and footer (siteChrome.tsx), the same ones every other page uses.
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <SiteHeader />
      <main className={area ? "page" : "page page-wide"} id="main" tabIndex={-1}>
        {health.data && !health.data.modelConfigured && <Notice kind="warn">No language model is configured, so investigations and evaluations cannot run. Importing and browsing still work.</Notice>}
        {health.error && <Notice kind="error">{health.error}</Notice>}
        {page}
      </main>
      <SiteFooter />
    </>
  );
}
