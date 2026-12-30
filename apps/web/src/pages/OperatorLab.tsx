import { useRef, useState } from "react";
import { Field, Notice } from "../ui";
/**
 * The Live Lab controls on the operator page: fetch new entries from AWS Builder Center, and review the new and changed ones.
 * Needs the lab token (the server's LAB_SYNC_TOKEN), kept for this browser tab only. "Review" asks for an evaluation of every entry, a few at a
 * time. An entry whose content and the method are unchanged since its last review comes back at once from the cache, so it only works on
 * what is new or changed, and it can be stopped and started again. It is the page version of scripts/lab-batch.mjs.
 */
const KEY = "reamplify.labToken";
const read = () => { try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; } };
const CONCURRENCY = 3;
interface Progress { total: number; done: number; cached: number; reviewed: number; failed: number }
interface Sync { fetched: number; added: number; updated: number; unchanged: number; removed: number; status: string; error: string | null }
interface Ranking { rankedTotal: number; thin: number; notScored: number }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function LabControls() {
  const [token, setToken] = useState(read);
  const [entered, setEntered] = useState(read());
  const [msg, setMsg] = useState<{ kind: "info" | "warn" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<"" | "sync" | "review">("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const stop = useRef(false);
  const headers = () => ({ "content-type": "application/json", "x-lab-token": token });
  const get = async (path: string) => {
    const r = await fetch(path, { headers: headers() });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw new Error(String(j.error ?? `Request failed (${r.status})`));
    return j;
  };
  async function loadRanking() { try { setRanking((await get("/api/lab/ranking?limit=1")) as unknown as Ranking); } catch { /* the counts are optional */ } }
  async function sync() {
    setBusy("sync"); setMsg(null);
    try {
      const r = await fetch("/api/lab/sync", { method: "POST", headers: headers(), body: "{}" });
      const j = (await r.json().catch(() => ({}))) as { run?: Sync; error?: string };
      if (!r.ok || !j.run) throw new Error(j.error ?? j.run?.error ?? `Sync failed (${r.status})`);
      const s = j.run;
      setMsg({ kind: "info", text: `Fetched ${s.fetched} entries: ${s.added} new, ${s.updated} changed, ${s.unchanged} unchanged, ${s.removed} removed.` });
    } catch (e) { setMsg({ kind: "error", text: (e as Error).message }); }
    finally { setBusy(""); }
  }
  async function evaluateOne(id: string): Promise<"cached" | "reviewed" | "failed"> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (stop.current) return "failed";
      const r = await fetch(`/api/lab/submissions/${encodeURIComponent(id)}/evaluate`, { method: "POST", headers: headers(), body: "{}" });
      const j = (await r.json().catch(() => ({}))) as { reused?: string; job?: { jobId: string } };
      if (r.status === 200) return j.reused === "cached" ? "cached" : "reviewed";
      if (r.status === 202 && j.job) {
        let status = "running";
        for (let i = 0; i < 120 && !stop.current && (status === "queued" || status === "running"); i++) {
          await wait(5000);
          status = String(((await get(`/api/lab/jobs/${j.job.jobId}`)) as { status?: string }).status ?? "failed");
        }
        if (status === "done") return "reviewed";
      } else if (r.status < 500 && r.status !== 202) return "failed";
      await wait(15000);
    }
    return "failed";
  }
  async function review() {
    setBusy("review"); setMsg(null); stop.current = false;
    try {
      const ids: string[] = [];
      for (let page = 1; page < 60; page++) {
        const j = (await get(`/api/lab/submissions?pageSize=50&sort=published_asc&page=${page}`)) as { items: { id: string }[]; totalPages: number };
        ids.push(...j.items.map((i) => i.id));
        if (page >= j.totalPages) break;
      }
      if (!ids.includes("reamplify-self")) ids.push("reamplify-self"); // the list already holds ReAmplify's own entry
      const p: Progress = { total: ids.length, done: 0, cached: 0, reviewed: 0, failed: 0 };
      setProgress({ ...p });
      const queue = [...ids];
      await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        while (queue.length && !stop.current) {
          const id = queue.shift()!;
          const out = await evaluateOne(id).catch(() => "failed" as const);
          p.done++; p[out]++;
          setProgress({ ...p });
        }
      }));
      setMsg({ kind: stop.current ? "warn" : p.failed ? "warn" : "info", text: stop.current ? `Stopped after ${p.done} of ${p.total}. Start again to continue; finished entries come back at once.` : `Done: ${p.reviewed} reviewed now, ${p.cached} already up to date, ${p.failed} failed. Start again to retry any that failed.` });
      await loadRanking();
    } catch (e) { setMsg({ kind: "error", text: (e as Error).message }); }
    finally { setBusy(""); }
  }
  return (
    <section className="card">
      <h2>Live Lab</h2>
      <p className="small muted">Fetch new entries from AWS Builder Center, then review the new and changed ones. Needs the lab token, kept in this browser tab only.</p>
      {!token ? (
        <form onSubmit={(e) => { e.preventDefault(); try { sessionStorage.setItem(KEY, entered.trim()); } catch { /* tab only */ } setToken(entered.trim()); void loadRanking(); }}>
          <Field label="Lab token">
            <input type="password" value={entered} onChange={(e) => setEntered(e.target.value)} autoComplete="off" />
          </Field>
          <button className="btn" type="submit" disabled={!entered.trim()}>Continue</button>
        </form>
      ) : (
        <>
          {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
          {progress && (
            <>
              <p role="status" className="small">Checked {progress.done} of {progress.total} entries. <strong>{progress.cached} were already up to date and were skipped</strong>, {progress.reviewed} reviewed now, {progress.failed} failed.</p>
              <p className="small muted">This count starts at the first entry each time, but nothing is redone: an entry reviewed before with the same content comes back in about 2 seconds. It slows down at entries that are new or changed.</p>
            </>
          )}
          {ranking && <p className="small muted">Ranking now: {ranking.rankedTotal} ranked, {ranking.thin} thin, {ranking.notScored} not scored.</p>}
          <div className="row">
            <button className="btn" type="button" disabled={busy !== ""} onClick={() => void sync()}>{busy === "sync" ? "Fetching…" : "Fetch new entries"}</button>
            <button className="btn" type="button" disabled={busy !== ""} onClick={() => void review()}>{busy === "review" ? "Reviewing…" : "Review new and changed"}</button>
            <button className="btn secondary" type="button" disabled={busy !== "review"} onClick={() => { stop.current = true; }}>Stop</button>
            <button className="btn small secondary" type="button" disabled={busy !== ""} onClick={() => { try { sessionStorage.removeItem(KEY); } catch { /* */ } setToken(""); setEntered(""); setProgress(null); setRanking(null); setMsg(null); }}>Forget the token</button>
          </div>
          <p className="small muted">A review of one entry takes about a minute, three run at a time. Closing this tab stops it.</p>
        </>
      )}
    </section>
  );
}