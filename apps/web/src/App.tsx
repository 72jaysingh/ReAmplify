import { useEffect } from "react";
import { href, useRoute } from "./router";
import { Notice, useAsync } from "./ui";
import { api } from "./api";
import { ImportPage } from "./pages/Import";
import { DossierPage, ProblemDetailPage, ProblemsPage } from "./pages/Problems";
import { CompetitionPage, CompetitionsPage } from "./pages/Competitions";
import { RoundPage } from "./pages/Round";
import { EvaluationPage } from "./pages/Evaluation";

interface Health { modelConfigured: boolean; model: string | null; authentication: string; webSearch: string }

export function App() {
  const route = useRoute();
  const health = useAsync(() => api<Health>("GET", "/api/health"), []);
  const mode = route[0] === "evaluator" ? "evaluator" : "innovator";
  const section = route[1] ?? "";

  useEffect(() => {
    document.title = `${mode === "evaluator" ? "Evaluator" : "Innovator"} · ReAmplify`;
  }, [mode]);

  let page;
  if (mode === "innovator") {
    if (section === "problems" && route[2]) page = <ProblemDetailPage id={route[2]} />;
    else if (section === "problems") page = <ProblemsPage />;
    else if (section === "dossier" && route[2]) page = <DossierPage id={route[2]} />;
    else page = <ImportPage />;
  } else if (section === "competitions" && route[2]) page = <CompetitionPage id={route[2]} />;
  else if (section === "rounds" && route[2]) page = <RoundPage id={route[2]} />;
  else if (section === "evaluations" && route[2]) page = <EvaluationPage id={route[2]} />;
  else page = <CompetitionsPage />;

  return (
    <>
      <header className="masthead">
        <div className="masthead-inner">
          <a className="brand" href={href("innovator")}>ReAmplify<small>working name</small></a>
          <nav className="tabs" aria-label="Mode">
            <a className="tab" href={href("innovator")} aria-current={mode === "innovator" ? "page" : undefined}>Innovator</a>
            <a className="tab" href={href("evaluator")} aria-current={mode === "evaluator" ? "page" : undefined}>Evaluator</a>
          </nav>
        </div>
        {mode === "innovator" ? (
          <nav className="subtabs" aria-label="Innovator sections">
            <a className="tab" href={href("innovator", "import")} aria-current={section === "import" || section === "" ? "page" : undefined}>Import</a>
            <a className="tab" href={href("innovator", "problems")} aria-current={section === "problems" || section === "dossier" ? "page" : undefined}>Problems</a>
          </nav>
        ) : (
          <nav className="subtabs" aria-label="Evaluator sections">
            <a className="tab" href={href("evaluator")} aria-current="page">Competitions</a>
          </nav>
        )}
      </header>
      <div className="local-note">Local mode: no sign-in, data stays on this computer in <code>data/store</code>. Web search: {health.data?.webSearch === "not_configured" ? "not configured" : health.data?.webSearch ?? "…"}.</div>
      <main className="page">
        {health.data && !health.data.modelConfigured && <Notice kind="warn">No language model is configured, so investigations and evaluations cannot run. Importing and browsing still work.</Notice>}
        {health.error && <Notice kind="error">{health.error}</Notice>}
        {page}
      </main>
    </>
  );
}
