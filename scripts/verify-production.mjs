// Checks the PRODUCTION deployment from outside, three ways: a bare HTTP client (no cookies, no credentials), a browser with JavaScript turned off,
// and a normal browser. It uses fresh inputs, not only the recorded sample. Results go to the console and to $OUT (JSON).
//   node scripts/verify-production.mjs            (uses https://reamplify.amplify.app)
// It makes real model calls (counted against the demo limits) and adds one problem to a throwaway browser workspace, which it then deletes.
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
const BASE = process.env.REAMPLIFY_URL ?? "https://reamplify.amplify.app";
const OUT = process.env.OUT ?? "verification-results.json";
const results = { base: BASE, startedAt: new Date().toISOString(), http: [], noJs: [], browser: [] };
const ms = (t) => Date.now() - t;
async function req(name, method, path, body) {
  const t = Date.now();
  let status = 0, json = null, text = "", error = null;
  try {
    const res = await fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(120_000) });
    status = res.status;
    text = await res.text();
    try { json = JSON.parse(text); } catch { /* not json */ }
  } catch (e) { error = String(e); }
  return { name, method, path, status, ms: ms(t), json, text, error };
}
/** A demo run: one POST, then polling the job if the answer is 202. Reports total time and the number of requests. */
async function demo(name, path, body) {
  const t = Date.now();
  const first = await req(name, "POST", path, body);
  let final = first, polls = 0;
  while (final.status === 202 && final.json?.statusUrl && polls < 30) {
    await new Promise((r) => setTimeout(r, 10_000));
    polls++;
    final = await req(name + " (poll)", "GET", new URL(final.json.statusUrl).pathname);
    if (final.json?.status !== "running") break;
  }
  return { ...final, name, firstStatus: first.status, firstMs: first.ms, polls, totalMs: ms(t) };
}
function log(r, extra = "") { console.log(`${String(r.status).padEnd(4)} ${String(r.totalMs ?? r.ms).padStart(6)}ms  ${r.name}${extra ? "  " + extra : ""}${r.error ? "  ERROR " + r.error : ""}`); }
// ---------- 1. bare HTTP client ----------
console.log("== bare HTTP client: no cookies, no credentials");
for (const p of ["/", "/llms.txt", "/robots.txt", "/sitemap.xml", "/sample", "/guide", "/evaluator", "/innovator/problems", "/library", "/api/health", "/api/sample/dossier", "/api/library", "/api/library/search?q=late+invoices", "/api/demo/investigate", "/api/demo/evaluate"]) {
  const r = await req(`GET ${p}`, "GET", p);
  const note = p === "/api/health" ? `mode=${r.json?.mode}` : p.startsWith("/api/library/search") ? `items=${r.json?.items?.length}` : p === "/api/library" ? `corpus=${r.json?.corpus?.total} topics=${r.json?.topics}` : /^\/(sample|guide|evaluator|library|innovator)/.test(p) ? `title="${(/<title>([^<]*)/.exec(r.text) ?? [])[1] ?? ""}" table=${/<table/.test(r.text)}` : `${r.text.length} bytes`;
  log(r, note);
  results.http.push({ name: r.name, status: r.status, ms: r.ms, note, error: r.error });
}
const inv = await demo("POST /api/demo/investigate (fresh problem)", "/api/demo/investigate", { problem: "Small veterinary clinics lose hours every week re-typing vaccination records sent by other clinics as PDFs." });
const invNote = inv.json?.result ? `first=${inv.firstStatus} polls=${inv.polls} verdict="${inv.json.result.verdict}" range=${inv.json.result.lowerBound}-${inv.json.result.upperBound} unknown=${inv.json.result.criteria.filter((c) => c.status === "unknown").length}/${inv.json.result.criteria.length} evidence=${inv.json.evidence.length} sites=${inv.json.sourceSummary?.length} models=${inv.json.modelsUsed}` : `first=${inv.firstStatus} body=${inv.text.slice(0, 200)}`;
log(inv, invNote);
results.http.push({ name: inv.name, status: inv.status, ms: inv.totalMs, firstStatus: inv.firstStatus, polls: inv.polls, note: invNote, unmetNeed: inv.json?.result?.criteria.find((c) => c.criterionId === "unmet-market-need") });
const evalNote = (r) => r.json?.evaluation ? `first=${r.firstStatus} polls=${r.polls} repo=${r.json.evaluation.repoAccess.status} files=${r.json.evaluation.repo?.fileCount ?? "-"} claims=[${r.json.evaluation.implementation.map((i) => i.status).join(", ")}] recommendation=${r.json.evaluation.recommendation.recommendation}` : `first=${r.firstStatus} body=${r.text.slice(0, 200)}`;
for (const [name, body] of [
  ["POST /api/demo/evaluate (preconfigured sample)", {}],
  ["POST /api/demo/evaluate (fresh: another public repo and claims)", { repository: "https://github.com/sindresorhus/slugify", claims: ["Converts a string to a URL-safe slug.", "Supports custom replacements.", "Includes automated tests.", "Uploads files to Amazon S3."] }],
  ["POST /api/demo/evaluate (repository that does not exist)", { repository: "https://github.com/zecode-labs-does-not-exist/nothing-here-12345", claims: ["Has a README."] }],
  ["POST /api/demo/evaluate (address that is not GitHub)", { repository: "https://gitlab.com/a/b" }],
]) {
  const r = await demo(name, "/api/demo/evaluate", body);
  const note = r.status === 400 ? `refused: ${r.json?.issues?.[0]?.message ?? r.json?.error}` : evalNote(r);
  log(r, note);
  results.http.push({ name, status: r.status, ms: r.totalMs, firstStatus: r.firstStatus, polls: r.polls, note, claims: r.json?.evaluation?.implementation?.map((i) => ({ claim: i.claim, status: i.status, detail: i.detail.slice(0, 220) })), repoAccess: r.json?.evaluation?.repoAccess });
}
// ---------- 2. browser with JavaScript off ----------
console.log("== browser with JavaScript turned off");
const browser = await chromium.launch();
{
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const p = await ctx.newPage();
  for (const path of ["/", "/sample", "/guide", "/evaluator", "/innovator/problems", "/library", "/#/innovator/problems"]) {
    const t = Date.now();
    const res = await p.goto(BASE + path, { waitUntil: "load" });
    const h1 = await p.locator("h1").first().innerText().catch(() => "");
    const words = (await p.locator("body").innerText()).split(/\s+/).length;
    const links = await p.locator("a[href]").count();
    const r = { name: `no-JS ${path}`, status: res?.status() ?? 0, ms: ms(t), note: `h1="${h1}" words=${words} links=${links} demoDocumented=${/api\/demo/.test(await p.content())}` };
    log(r, r.note);
    results.noJs.push(r);
  }
  await ctx.close();
}
// ---------- 3. normal browser, fresh inputs ----------
console.log("== normal browser");
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const step = async (name, fn) => { const t = Date.now(); let ok = false, note = ""; try { note = (await fn()) ?? ""; ok = true; } catch (e) { note = String(e).slice(0, 200); } const r = { name, status: ok ? "PASS" : "FAIL", ms: ms(t), note }; log(r, note); results.browser.push(r); return ok; };
  await step("landing loads, cookie card floats", async () => { await p.goto(BASE + "/", { waitUntil: "networkidle" }); const pos = await p.locator(".banner").evaluate((el) => getComputedStyle(el).position); if (pos !== "fixed") throw new Error("banner is " + pos); return "position=fixed"; });
  await step("innovator: add a fresh problem without any cookie choice", async () => {
    await p.goto(BASE + "/#/innovator/problems", { waitUntil: "networkidle" });
    await p.getByLabel("Your problem statement").fill("Community libraries spend volunteer hours every month chasing overdue books with phone calls because their software sends no reminders.");
    await p.getByLabel(/Records from a source/).check();
    await p.getByRole("button", { name: "Add to my problems" }).click();
    await p.getByText(/Added 1 of 1 row/).waitFor({ timeout: 30000 });
    return "added";
  });
  await step("innovator: investigate it with web search (live)", async () => {
    await p.locator(".list a.item", { hasText: "Community libraries spend volunteer hours" }).first().click();
    const box = p.getByLabel("Also search the web for sources");
    await box.waitFor();
    if (await box.isEnabled()) await box.check();
    await p.getByRole("button", { name: "Investigate this problem" }).click();
    await p.getByText(/Ruling · computed by the rubric engine/).waitFor({ timeout: 150000 });
    const verdict = await p.locator(".ruling .verdict").innerText();
    const unknown = await p.locator(".unknown-cell").count();
    return `verdict="${verdict}" unknownCriteria=${unknown}`;
  });
  await step("evaluator: one press runs the sample evaluation (live)", async () => {
    await p.goto(BASE + "/#/evaluator", { waitUntil: "networkidle" });
    await p.getByRole("button", { name: "Run the sample evaluation" }).click();
    await p.getByText(/Repository: read/).waitFor({ timeout: 150000 });
    const claims = await p.locator("text=Validates values against a JSON Schema").count();
    return `repository read, false claim listed=${claims > 0}`;
  });
  await step("evaluator: a person records a decision", async () => {
    await p.getByLabel("Your name").fill("Verification run");
    await p.getByLabel(/Reason/).fill("Checking that a recorded decision is shown. Not a real judgement.");
    await p.getByRole("button", { name: "Record decision" }).click();
    await p.getByText("Verification run").first().waitFor({ timeout: 30000 });
    return "decision shown";
  });
  await step("clean up: delete this browser's data", async () => {
    await p.goto(BASE + "/#/settings/data", { waitUntil: "networkidle" });
    await p.getByLabel(/Type DELETE MY DATA/).fill("DELETE MY DATA");
    await p.getByRole("button", { name: "Delete all my data" }).click();
    await p.getByText(/Deleted \d+ record/).waitFor({ timeout: 30000 });
    return "deleted";
  });
  results.browser.push({ name: "console or page errors", status: errors.length ? "FAIL" : "PASS", note: errors.slice(0, 3).join(" | ") });
  console.log(`${errors.length ? "FAIL" : "PASS"}  console or page errors ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await browser.close();
results.finishedAt = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log("results written to " + OUT);