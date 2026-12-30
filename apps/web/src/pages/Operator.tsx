import { useEffect, useState } from "react";
import { Field, Notice, PageHead, fmtDate } from "../ui";
import { LabControls } from "./OperatorLab";
/**
 * The operator's page (#/operator, linked as "Operator" in the footer). Manages the YouTube cookies the video worker uses, so a lost or
 * expired file can be replaced from ReAmplify itself. Needs the operator token; it is kept for this browser tab only (sessionStorage).
 * The page never receives cookie values, only counts, names and dates; "Download backup" is the one action that returns the file.
 */
interface Version { version: number; createdAt: string; deletedAt: string | null; meta: { kept?: number; dropped?: number; loginCookies?: string[]; earliestExpiry?: string | null; latestExpiry?: string | null; restoredFrom?: number; note?: string } }
interface Status { current: Version | null; versions: Version[] }
const KEY = "reamplify.operatorToken";
const read = () => { try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; } };

export function OperatorPage() {
  const [token, setToken] = useState(read);
  const [entered, setEntered] = useState(read());
  const [status, setStatus] = useState<Status | null>(null);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ kind: "info" | "warn" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(path, { method, headers: { "content-type": "application/json", "x-operator-token": token }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
    return j;
  };
  const load = async () => {
    if (!token) return;
    try { setStatus((await call("GET", "/api/admin/youtube-cookies")) as Status); }
    catch (e) { setStatus(null); setMsg({ kind: "error", text: (e as Error).message }); }
  };
  useEffect(() => { void load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (f: () => Promise<string>) => {
    setBusy(true); setMsg(null);
    try { setMsg({ kind: "info", text: await f() }); await load(); }
    catch (e) { setMsg({ kind: "error", text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const save = () => act(async () => {
    const r = (await call("PUT", "/api/admin/youtube-cookies", { text, ...(note.trim() ? { note: note.trim() } : {}) })) as { saved: Version; summary: { kept: number; dropped: number } };
    setText(""); setNote("");
    return `Saved as version ${r.saved.version}: kept ${r.summary.kept} YouTube cookie(s), dropped ${r.summary.dropped} from other sites.`;
  });
  const backup = async () => {
    setMsg(null);
    const r = await fetch("/api/admin/youtube-cookies/backup", { headers: { "x-operator-token": token } });
    if (!r.ok) { setMsg({ kind: "error", text: ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Download failed (${r.status})` }); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob());
    a.download = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "youtube-cookies.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const v = status?.current;
  return (
    <div className="wk">
      <PageHead title="Operator" lede="Controls for the people who run this ReAmplify. Not linked from the menu." />
      <LabControls />
      {!token ? (
        <form onSubmit={(e) => { e.preventDefault(); try { sessionStorage.setItem(KEY, entered.trim()); } catch { /* tab only */ } setToken(entered.trim()); }}>
          <Field label="Operator token" hint="Kept in this browser tab only, and forgotten when the tab closes.">
            <input type="password" value={entered} onChange={(e) => setEntered(e.target.value)} autoComplete="off" />
          </Field>
          <button className="btn" type="submit" disabled={!entered.trim()}>Continue</button>
        </form>
      ) : (
        <>
          <section className="card">
            <h2>YouTube cookies for the video worker</h2>
            <p className="small muted">YouTube refuses downloads from cloud addresses without a signed-in session. Export cookies from a separate Google account, signed in to YouTube in a private window, then close that window without signing out. Only youtube.com cookies are kept; anything else in the file is dropped before it is stored. Values are stored encrypted and are never shown here.</p>
            {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
            {status && (v ? (
              <Notice kind="info">
                <strong>In use: version {v.version}</strong>, saved {fmtDate(v.createdAt)}. {v.meta.kept} cookie(s){v.meta.loginCookies?.length ? `, signed in (${v.meta.loginCookies.join(", ")})` : ", not signed in"}.
                {v.meta.earliestExpiry ? ` The first cookie expires ${fmtDate(v.meta.earliestExpiry)}; YouTube can end the session sooner.` : ""}
                {v.meta.restoredFrom ? ` Restored from version ${v.meta.restoredFrom}.` : ""}
              </Notice>
            ) : <Notice kind="warn">No YouTube cookies are stored. Video jobs from YouTube will be refused on cloud workers.</Notice>)}
            <Field label="cookies.txt" hint="Choose the exported file, or paste its contents.">
              <input type="file" accept=".txt,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
            </Field>
            <Field label="Or paste">
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} spellCheck={false} placeholder="# Netscape HTTP Cookie File" />
            </Field>
            <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. exported 27 Dec from the test account" /></Field>
            <div className="row">
              <button className="btn" type="button" disabled={busy || !text.trim()} onClick={() => void save()}>Save as new version</button>
              <button className="btn secondary" type="button" disabled={busy || !v} onClick={() => void backup()}>Download backup</button>
              <button className="btn secondary" type="button" disabled={busy || !v} onClick={() => { if (confirm(`Delete version ${v?.version}? The previous version, if any, comes back into use, and this one can still be restored.`)) void act(async () => `Deleted version ${((await call("DELETE", "/api/admin/youtube-cookies")) as { deleted: number }).deleted}.`); }}>Delete current</button>
            </div>
          </section>
          {status && status.versions.length > 0 && (
            <section className="card">
              <h2>Versions</h2>
              <p className="small muted">Every save is kept. Restoring copies a version forward as the newest.</p>
              <ul className="list">
                {status.versions.map((x) => (
                  <li key={x.version} className="row">
                    <span>v{x.version} · {fmtDate(x.createdAt)} · {x.meta.kept} cookie(s){x.deletedAt ? ` · deleted ${fmtDate(x.deletedAt)}` : x.version === v?.version ? " · in use" : ""}{x.meta.note ? ` · ${x.meta.note}` : ""}</span>
                    {x.version !== v?.version && <button className="btn small secondary" type="button" disabled={busy} onClick={() => void act(async () => `Restored version ${x.version} as version ${((await call("POST", "/api/admin/youtube-cookies/restore", { version: x.version })) as { restored: Version }).restored.version}.`)}>Restore</button>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p><button className="btn small secondary" type="button" onClick={() => { try { sessionStorage.removeItem(KEY); } catch { /* */ } setToken(""); setEntered(""); setStatus(null); }}>Forget the token</button></p>
        </>
      )}
    </div>
  );
}
