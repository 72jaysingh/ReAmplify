// Keeps the Live Lab ranking complete without anyone watching. One pass: fetch the current entries, ask the server what still needs a review
// (never reviewed, write-up changed, or left incomplete by a search quota, a throttle or a failed read), review those, and ask again.
// When a pass makes no progress it waits (a quota can come back, a throttle passes) and tries the same entries again, up to 4 real runs each.
// A result that is already complete is never touched, and a later run cut short never replaces a more complete one (the server keeps the best).
//   LAB_SYNC_TOKEN=... REAMPLIFY_URL=https://reamplify.amplify.app node scripts/lab-autopilot.mjs [--concurrency 3] [--max-passes 12] [--wait-min 20]
// Resumable: stop it and start it again at any time. On Windows it keeps the computer awake while it runs.
import { spawn } from "node:child_process";
const base = process.env.REAMPLIFY_URL ?? "http://127.0.0.1:8787";
const token = process.env.LAB_SYNC_TOKEN ?? "";
if (!token) { console.error("LAB_SYNC_TOKEN is not set."); process.exit(2); }
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? Number(process.argv[i + 1]) : d; };
const concurrency = arg("--concurrency", 3), maxPasses = arg("--max-passes", 12), waitMin = arg("--wait-min", 20);
const H = { "content-type": "application/json", "x-lab-token": token };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(`${new Date().toISOString()}  ${m}`);
/** A dropped connection on this side is not a failed review: tries again with a growing wait. */
async function http(method, path, body) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(base + path, { method, headers: H, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      const j = await r.json().catch(() => ({}));
      return { status: r.status, body: j };
    } catch (e) { if (i >= 6) throw e; await sleep(3000 * (i + 1)); }
  }
}
let awake = null;
if (process.platform === "win32") {
  awake = spawn("powershell", ["-NoProfile", "-Command", "Add-Type -Namespace W -Name K -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; while ($true) { [W.K]::SetThreadExecutionState(0x80000001) | Out-Null; Start-Sleep 30 }"], { stdio: "ignore" });
  process.on("exit", () => awake?.kill());
}
async function review(item) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await http("POST", `/api/lab/submissions/${encodeURIComponent(item.id)}/evaluate`, { force: true });
    if (r.status === 200) return "reviewed";
    if (r.status === 202 && r.body.job) {
      let status = "running";
      for (let i = 0; i < 180 && (status === "queued" || status === "running"); i++) {
        await sleep(5000);
        status = String((await http("GET", `/api/lab/jobs/${r.body.job.jobId}`)).body.status ?? "failed");
      }
      if (status === "done") return "reviewed";
    } else if (r.status < 500 && r.status !== 202) return `refused (${r.status} ${r.body.code ?? ""})`;
    await sleep(20000);
  }
  return "failed";
}
log(`autopilot on ${base}, ${concurrency} at a time, at most ${maxPasses} passes`);
const first = await http("POST", "/api/lab/rescore", {});
log(`rescore: HTTP ${first.status}`);
for (let pass = 1; pass <= maxPasses; pass++) {
  const s = await http("POST", "/api/lab/sync", {});
  const run = s.body.run;
  log(`pass ${pass}: sync ${run ? `${run.fetched} entries, ${run.added} new, ${run.updated} changed, ${run.removed} removed` : `HTTP ${s.status}`}`);
  const q = await http("GET", "/api/lab/queue");
  if (q.status !== 200) { log(`queue unavailable (HTTP ${q.status}); waiting ${waitMin} min`); await sleep(waitMin * 60_000); continue; }
  const items = q.body.items;
  log(`queue: ${q.body.counts.new} new, ${q.body.counts.changed} changed, ${q.body.counts.incomplete} incomplete, ${q.body.counts.gaveUp} gave up after 4 tries, of ${q.body.counts.total}`);
  if (items.length === 0) { log("nothing left to review"); break; }
  const todo = [...items];
  const results = { reviewed: 0, other: 0 };
  let done = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (todo.length) {
      const it = todo.shift();
      const out = await review(it).catch((e) => `error (${String(e).slice(0, 80)})`);
      done++; if (out === "reviewed") results.reviewed++; else results.other++;
      if (out !== "reviewed") log(`  ${it.id} ${it.why}: ${out}`);
      if (done % 10 === 0) log(`  ${done} of ${items.length} done`);
    }
  }));
  log(`pass ${pass} finished: ${results.reviewed} reviewed, ${results.other} not completed`);
  const after = (await http("GET", "/api/lab/queue")).body.items?.length ?? items.length;
  if (after === 0) { log("nothing left to review"); break; }
  log(`${after} still need a review; ${after >= items.length ? `no progress, waiting ${waitMin} min` : "continuing in 1 min"}`);
  await sleep((after >= items.length ? waitMin : 1) * 60_000);
}
const rk = (await http("GET", "/api/lab/ranking?limit=1")).body;
log(`ranking now: ${rk.rankedTotal} ranked, ${rk.thin} thin, ${rk.notScored} not scored`);
log("AUTOPILOT DONE");
awake?.kill();
