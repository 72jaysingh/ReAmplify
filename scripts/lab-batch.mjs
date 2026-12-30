// Evaluates every Lab submission on a running server, a few at a time, with the owner token (no visitor limits).
// Resumable: a submission with a finished evaluation for its current content is returned from cache at once.
//   LAB_SYNC_TOKEN=... REAMPLIFY_URL=https://... node scripts/lab-batch.mjs [--concurrency 2] [--limit N]
// Writes one JSON line per submission to stdout: id, outcome, seconds, score, share, ranked, error.
const base = process.env.REAMPLIFY_URL ?? "http://127.0.0.1:8787";
const token = process.env.LAB_SYNC_TOKEN ?? "";
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? Number(process.argv[i + 1]) : d; };
const concurrency = arg("--concurrency", 2), limit = arg("--limit", Infinity);
const H = { "content-type": "application/json", ...(token ? { "x-lab-token": token } : {}) };
/** fetch with retries: a dropped connection on this side is not a failed evaluation. */
async function fetch(url, init) { for (let i = 0; ; i++) { try { return await globalThis.fetch(url, init); } catch (e) { if (i >= 6) throw e; await new Promise((r) => setTimeout(r, 2000 * (i + 1))); } } }
const get = async (p) => (await fetch(base + p, { headers: H })).json();
const ids = [];
for (let page = 1; page < 50; page++) {
  const r = await get(`/api/lab/submissions?pageSize=50&page=${page}&sort=published_asc`);
  ids.push(...r.items.map((i) => i.id));
  if (page >= r.totalPages) break;
}
if (!ids.includes("reamplify-self")) ids.push("reamplify-self");
const queue = ids.slice(0, limit);
console.error(`${queue.length} submissions, concurrency ${concurrency}`);
let done = 0;
async function one(id) {
  const t = Date.now();
  let outcome = "?", decision = null, error = null, evalId = null;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(`${base}/api/lab/submissions/${id}/evaluate`, { method: "POST", headers: H, body: "{}" });
      const j = await r.json().catch(() => ({}));
      if (r.status === 200) { outcome = j.reused === "cached" ? "cached" : "done"; evalId = j.evaluation.id; break; }
      if (r.status === 202) {
        evalId = j.job.jobId;
        for (let i = 0; i < 120; i++) {
          await new Promise((x) => setTimeout(x, 5000));
          const s = await get(`/api/lab/jobs/${evalId}`);
          if (!["queued", "running"].includes(s.status)) { outcome = s.status; error = s.error?.message ?? null; break; }
        }
        if (outcome === "done") break;
        if (outcome === "failed" && attempt < 2) { await new Promise((x) => setTimeout(x, 15000)); continue; }
        break;
      }
      outcome = `http_${r.status}`; error = j.error ?? null;
      if (r.status >= 500 && attempt < 2) { await new Promise((x) => setTimeout(x, 15000)); continue; }
      break;
    }
    if (evalId && (outcome === "done" || outcome === "cached")) {
      const e = await get(`/api/lab/evaluations/${evalId}`);
      const d = e.evaluation?.report?.decision;
      if (d) decision = { score: d.score, share: Math.round(d.share * 100) / 100, ranked: d.ranked };
    }
  } catch (e) { outcome = "error"; error = String(e).slice(0, 200); }
  done++;
  console.log(JSON.stringify({ n: done, id, outcome, seconds: Math.round((Date.now() - t) / 1000), ...decision, error }));
}
const workers = Array.from({ length: concurrency }, async () => { while (queue.length) await one(queue.shift()); });
await Promise.all(workers);
console.error("finished");
