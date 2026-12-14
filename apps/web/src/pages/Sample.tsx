import { api } from "../api";
import { DossierView } from "../Dossier";
import { Notice, fmtDate, useAsync } from "../ui";
import type { Dossier } from "@reamplify/agents";
import { href } from "../router";
/** A finished result that needs no model call, so anyone can see what a dossier looks like. It is a recording, and says so. */
export function SamplePage() {
  const d = useAsync(() => api<Dossier & { recorded?: boolean }>("GET", "/api/sample/dossier"), []);
  return (
    <div>
      <p><a href={href()}>← Home</a></p>
      <h1>Sample result</h1>
      {d.error && <Notice kind="error">{d.error}</Notice>}
      {d.data && (
        <>
          <Notice kind="info">
            <strong>This is a recording, not a live run.</strong> It was made on {fmtDate(d.data.generatedAt)} with {d.data.modelsUsed.join(", ")} and web search, on three problem statements written by the team. Nothing on this page is computed now. To get a live one, <a href={href("innovator", "problems")}>add a problem</a> and investigate it.
          </Notice>
          <p className="lede">{d.data.problem.statement}</p>
          <DossierView dossier={d.data} />
        </>
      )}
      {!d.data && !d.error && <p className="busy">Loading…</p>}
    </div>
  );
}