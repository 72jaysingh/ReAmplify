import { useState } from "react";
import { api, describeError, workspaceHeaders } from "../api";
import { href } from "../router";
import { forgetWorkspace } from "../consentStore";
import { Field, Notice, useAsync } from "../ui";

interface Exported { counts: Record<string, number> }

const PHRASE = "DELETE MY DATA";

export function DataPage() {
  const preview = useAsync(async () => {
    const res = await fetch("/api/data/export", { credentials: "same-origin", headers: workspaceHeaders() });
    if (!res.ok) throw new Error("Could not read your data.");
    return (await res.json()) as Exported;
  }, []);
  const sharing = useAsync(() => api<{ enabled: boolean }>("GET", "/api/settings/sharing"), []);
  const [sharingErr, setSharingErr] = useState<string | null>(null);
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const total = preview.data ? Object.values(preview.data.counts).reduce((a, b) => a + b, 0) : 0;

  async function download() {
    setErr(null);
    try {
      const res = await fetch("/api/data/export", { credentials: "same-origin", headers: workspaceHeaders() });
      if (!res.ok) throw new Error("Could not export your data.");
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `reamplify-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setErr(describeError(e));
    }
  }

  async function erase() {
    setBusy(true);
    setErr(null);
    setDone(null);
    try {
      const r = await api<{ total: number }>("DELETE", "/api/data", { confirm: PHRASE });
      forgetWorkspace();
      setDone(`Deleted ${r.total} record(s). Your saved work is gone from this site, and this browser will start a new workspace.`);
      setPhrase("");
      preview.reload();
    } catch (e) {
      setErr(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="legal">
      <h1>Your data</h1>
      <p className="lede">See what is stored, take a copy, or delete all of it. This works on the data in this installation. It does not touch the cookie settings stored in your browser, which you manage in <a href={href("settings", "cookies")}>Cookie settings</a>.</p>

      <div className="card">
        <h2>What is stored</h2>
        {preview.error && <Notice kind="error">{preview.error}</Notice>}
        {preview.data ? (
          total === 0 ? <p>Nothing is stored.</p> : (
            <table>
              <thead><tr><th>Kind</th><th>Records</th></tr></thead>
              <tbody>
                {Object.entries(preview.data.counts).filter(([, n]) => n > 0).map(([k, n]) => <tr key={k}><td data-label="Kind">{k}</td><td data-label="Records">{n}</td></tr>)}
              </tbody>
            </table>
          )
        ) : <p className="busy">Loading…</p>}
      </div>

      <div className="card">
        <h2>Download a copy</h2>
        <p>One JSON file with everything above: your imported records, results, evidence, rubrics, competitions, submissions and decisions, including names you typed when recording decisions.</p>
        <button className="btn secondary" type="button" onClick={() => void download()}>Download my data (JSON)</button>
      </div>

      <section className="card" aria-labelledby="share-title">
        <h2 id="share-title">Shared library</h2>
        <p>When you investigate a problem, the public evidence found for it (quotes from public pages and posts, with their links) can be filed in the shared library under a neutral one-sentence description, so the next person with a similar problem does not repeat the search. Your own text, your imported records, your decisions and anything that looks like personal data are never filed. This is on unless you turn it off.</p>
        <label className="check">
          <input type="checkbox" checked={sharing.data?.enabled ?? true} disabled={!sharing.data}
            onChange={(e) => { setSharingErr(null); api("PUT", "/api/settings/sharing", { enabled: e.target.checked }).then(() => sharing.reload?.()).catch((x) => setSharingErr(describeError(x))); }} />
          Add the public evidence from my research to the shared library
        </label>
        <p className="small muted">Turning this off stops new additions. Earlier additions are not tied to you and cannot be found or removed from here. <a href={href("library")}>See what the library holds</a>.</p>
        {sharingErr && <Notice kind="error">{sharingErr}</Notice>}
      </section>
      <form className="card" onSubmit={(e) => { e.preventDefault(); void erase(); }}>
        <h2>Delete everything</h2>
        <p>This removes all of the data above and cannot be undone. Download a copy first if you may need it.</p>
        <Field label={`Type ${PHRASE} to confirm`}>
          <input type="text" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" />
        </Field>
        <button className="btn" type="submit" disabled={phrase !== PHRASE || busy}>{busy ? "Deleting…" : "Delete all my data"}</button>
        {err && <Notice kind="error">{err}</Notice>}
        {done && <p role="status">{done}</p>}
      </form>

      <p className="small muted">Questions or requests that this page does not cover: see the <a href={href("legal", "privacy")}>Privacy policy</a> for how to contact us.</p>
    </div>
  );
}
