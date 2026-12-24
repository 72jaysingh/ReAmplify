// Checks the demo job lifecycle on a deployed environment: 202 when a run outlasts the wait budget, the status URL, the work finishing
// after the response, the result being retrievable, and a repeated request getting the same job instead of a second run.
//   REAMPLIFY_URL=https://preview-...amplify.app node scripts/check-jobs.mjs
// Set REAMPLIFY_JOB_WAIT_MS low on that environment first so runs take the 202 path. Makes real model calls.
const base = process.env.REAMPLIFY_URL ?? "https://preview-ib4r--reamplify.amplify.app";
const tag = process.env.TAG ?? new Date().toISOString().slice(11, 19);
const t0 = Date.now(); const s = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
async function post(path, body) { const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, json, text }; }
let failures = 0;
const check = (name, ok, detail = "") => { if (!ok) failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
for (const [path, body] of [
  ["/api/demo/investigate", { problem: `Rural bakeries lose hours each week phoning flour suppliers to compare prices and delivery dates (run ${tag}).` }],
  ["/api/demo/evaluate", { claims: ["Exports a function named isPlainObject as the default export.", `Sends an email when a value is not a plain object (run ${tag}).`] }],
]) {
  console.log("==", path);
  const a = await post(path, body);
  console.log(s(), "first POST:", a.status, a.json?.status ?? a.text.slice(0, 200));
  check("the first answer is 202 with a status URL", a.status === 202 && !!a.json?.statusUrl, String(a.status));
  if (!a.json?.statusUrl) continue;
  check("the status URL is https", a.json.statusUrl.startsWith("https://"), a.json.statusUrl);
  const b = await post(path, body);
  check("a repeated request returns the same job", b.json?.jobId === a.json.jobId && b.json?.repeated === true, `${b.status}`);
  let j;
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const r = await fetch(a.json.statusUrl);
    j = { status: r.status, json: await r.json() };
    if (j.json.status !== "running") break;
  }
  console.log(s(), "final status:", j.status, j.json.status);
  check("the job finished after the response and its result can be read with no credentials", j.status === 200 && j.json.status === "done");
  if (path.endsWith("investigate")) check("the result holds a dossier", !!j.json.result?.verdict, `${j.json.result?.verdict}`);
  else check("the result holds an evaluation", !!j.json.evaluation?.recommendation, `repo=${j.json.evaluation?.repoAccess?.status} claims=${JSON.stringify(j.json.evaluation?.implementation?.map((x) => x.status))}`);
  const c = await post(path, body);
  check("sending it again after it finished returns the finished job without a new run", c.status === 200 && c.json?.jobId === a.json.jobId, `${c.status}`);
}
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exit(failures ? 1 : 0);
