// Live check of the Live Evaluation Lab against a RUNNING server: sync from Builder Center, list, evaluate one submission with the real
// model chain, poll the job, read the report, then compare and simulate. Real network and model calls.
//   LAB_SYNC_TOKEN=... REAMPLIFY_URL=http://127.0.0.1:8787 node scripts/lab-smoke.mjs [submissionId]
const base = process.env.REAMPLIFY_URL ?? "http://127.0.0.1:8787";
const token = process.env.LAB_SYNC_TOKEN ?? "";
const t0 = Date.now();
const log = (...a) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s`, ...a);
async function call(method, path, body, headers = {}) {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await r.json().catch(() => null);
  return { status: r.status, j };
}
const skipSync = process.argv.includes("--no-sync");
if (!skipSync) {
  const s = await call("POST", "/api/lab/sync", {}, { "x-lab-token": token });
  log("sync", s.status, JSON.stringify(s.j?.run ?? s.j));
}
const ov = await call("GET", "/api/lab/overview");
log("overview", ov.status, JSON.stringify(ov.j?.stats));
const list = await call("GET", "/api/lab/submissions?pageSize=5&hasRepo=true&hasLive=true");
log("list", list.status, "total", list.j?.total, "first:", list.j?.items?.map((i) => `${i.id} ${i.title.slice(0, 40)}`).join(" | "));
const id = process.argv.find((a, i) => i > 1 && !a.startsWith("--")) ?? list.j?.items?.[0]?.id;
if (!id) { log("no submission to evaluate"); process.exit(1); }
const ev = await call("POST", `/api/lab/submissions/${id}/evaluate`, {}, token ? { "x-lab-token": token } : {});
log("evaluate", ev.status, ev.j?.status, ev.j?.reused, ev.j?.job?.jobId ?? ev.j?.evaluation?.id, ev.j?.error ?? "");
let evalId = ev.j?.job?.jobId ?? ev.j?.evaluation?.id;
if (ev.status === 202) {
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const j = await call("GET", `/api/lab/jobs/${evalId}`);
    if (i % 3 === 0 || j.j?.status !== "running") log("job", j.j?.status, j.j?.stage ?? "", j.j?.error?.message ?? "");
    if (!["queued", "running"].includes(j.j?.status)) break;
  }
}
const rep = await call("GET", `/api/lab/evaluations/${evalId}`);
const r = rep.j?.evaluation?.report;
log("report", rep.status, rep.j?.evaluation?.status, rep.j?.evaluation?.error?.message ?? "");
if (r) {
  log("label:", r.label);
  log("range", r.scores.lowerBound, "-", r.scores.upperBound, "coverage", r.scores.coverage, "verdict", r.scores.verdict, "recommendation", r.recommendation.recommendation);
  for (const c of r.scores.criteria) log("  criterion", c.name, c.status, c.score ?? "-", (c.rationale ?? c.unknownReason ?? "").slice(0, 110));
  for (const q of r.requirements) log("  requirement", q.id, q.status, "-", q.detail.slice(0, 120));
  for (const c of r.claims) log("  claim", c.status, "-", c.claim.slice(0, 90));
  log("repo", r.repoAccess.status, r.repo ? `${r.repo.fileCount} files` : "", "evidence", r.evidence.length, "sources", r.provenance.length, "models", r.modelsUsed.join(","));
  const sim = await call("POST", "/api/lab/simulate", { ref: evalId, weights: { "technical-innovation": 40, "craft-execution": 40, "usefulness-impact": 10, "creativity-storytelling": 10 } });
  log("simulate", sim.status, sim.j?.simulated ? `${sim.j.simulated.lowerBound}-${sim.j.simulated.upperBound}` : JSON.stringify(sim.j));
  const again = await call("POST", `/api/lab/submissions/${id}/evaluate`, {});
  log("evaluate again", again.status, again.j?.reused);
}
const hist = await call("GET", `/api/lab/submissions/${id}/history`);
log("history", hist.status, hist.j?.items?.length);
