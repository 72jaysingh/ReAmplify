// Writes a real HTML page for each public route, so a reader that does not run JavaScript gets the content instead of an empty shell.
// The interactive app still loads on top of it. Run after the web build: node scripts/prerender.mjs
import fs from "node:fs";
import path from "node:path";
const dist = "apps/web/dist";
const shell = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const sample = JSON.parse(fs.readFileSync("apps/server/src/samples/sample-dossier.json", "utf8"));
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ORIGIN = "https://reamplify.amplify.app";
const nav = `<nav aria-label="Pages"><a href="/">Home</a> | <a href="/sample">Sample result</a> | <a href="/guide">How to test</a> | <a href="/innovator/problems">Problems</a> | <a href="/evaluator">Evaluator</a> | <a href="/library">Library</a> | <a href="/llms.txt">llms.txt</a></nav>`;
const open = (hash) => `<p><a href="/#/${hash}"><strong>Open the interactive app on this page</strong></a> (it needs JavaScript).</p>`;
const DEMO = `<h2>Run the real pipeline from a program</h2>
<p>No browser, cookie or account is needed. <code>GET ${ORIGIN}/api/demo/investigate</code> describes the call. To run it:</p>
<pre>curl -X POST ${ORIGIN}/api/demo/investigate -H "content-type: application/json" -d '{"problem":"Small businesses spend hours each week reconciling supplier invoices by hand."}'</pre>
<p>It returns the dossier as JSON (verdict, score range, a score or Unknown per criterion, evidence with quotes and links) and stores nothing. A run takes 10 to 60 seconds: within about 20 seconds the answer is the result, otherwise HTTP 202 with a <code>statusUrl</code> to poll every 10 seconds. Errors are JSON with <code>error</code>, <code>code</code> and <code>retryable</code>. Limited per address and per day.</p>`;
function sampleHtml() {
  const r = sample.result;
  const rows = r.criteria.map((c) => `<tr><td>${esc(c.name)} (weight ${c.weight})</td><td>${c.status === "scored" ? `${c.score} / 10` : "Unknown"}</td><td>${esc(c.status === "scored" ? c.rationale : `${c.unknownReason ?? ""}${c.neededEvidence ? ` Needs: ${c.neededEvidence}` : ""}`)}</td></tr>`).join("\n");
  const ev = sample.evidence.map((e) => { const p = e.evidence.provenance[0]; return `<li><strong>${esc(e.evidence.stance)}</strong>: ${esc(e.evidence.claim)}${e.evidence.quote ? `<blockquote>${esc(e.evidence.quote)}</blockquote>` : ""}<small>Source: ${p?.sourceUrl ? `<a href="${esc(p.sourceUrl)}">${esc(p.sourceUrl)}</a>` : esc(p?.sourceName)} | retrieved ${esc((p?.retrievedAt ?? "").slice(0, 10))} | hash ${esc((p?.contentHash ?? "").slice(0, 12))}</small></li>`; }).join("\n");
  return `<h1>Sample result</h1>
<p><strong>This is a recording, not a live run.</strong> It was made on ${esc(sample.generatedAt.slice(0, 10))} with ${esc(sample.modelsUsed.join(", "))} and web search, on three problem statements written by the team. The same data is at <a href="/api/sample/dossier">/api/sample/dossier</a> as JSON.</p>
<p>Problem: ${esc(sample.problem.statement)}</p>
<h2>Ruling: ${esc(r.verdict)}</h2>
<p>Score range ${r.lowerBound} to ${r.upperBound} out of ${r.totalWeight}. Evidence coverage ${Math.round(r.coverage * 100)}%. Reject below ${r.thresholds.reject}, qualify at ${r.thresholds.qualify}. A criterion with no evidence says Unknown and is never counted as zero.</p>
<h2>Criteria</h2>
<table border="1" cellpadding="6"><thead><tr><th>Criterion</th><th>Result</th><th>Basis</th></tr></thead><tbody>
${rows}
</tbody></table>
<h2>Evidence (${sample.evidence.length} items, ${sample.droppedFindings.length} further findings were dropped because their quote could not be verified in the cited source)</h2>
<ul>${ev}</ul>
<h2>Warnings</h2><ul>${sample.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
<p>AI-assisted result. It can be wrong or incomplete. Check the quoted sources yourself.</p>
${open("sample")}`;
}
const pages = {
  "sample": { title: "Sample result", desc: "A recorded real ReAmplify result: ruling, score range, criteria and evidence with quotes and links.", body: sampleHtml() },
  "guide": { title: "How to test ReAmplify", desc: "A two-minute test script for people and automated reviewers, with the exact pages and endpoints.", body: `<h1>How to test ReAmplify</h1>
<p>No sign-in and no cookies, and there is nothing to accept first. The same steps are in plain text at <a href="/llms.txt">/llms.txt</a>.</p>
<ol>
<li>Read the <a href="/sample">recorded sample result</a>. Look for a ruling, a score range, a criteria table where some criteria say Unknown, and evidence with quotes, links and hashes.</li>
<li>Run the real pipeline once from a program (see below), or in a browser on <a href="/#/innovator/problems">Problems</a>: type a problem, choose "Records from a source", press "Add to my problems", open it and press "Investigate this problem".</li>
<li>Look at the <a href="/library">shared library</a>: collected public posts and earlier research that later investigations can reuse.</li>
<li>Try <a href="/evaluator">Evaluator mode</a>: create a competition, a round and a submission, then evaluate. It ends in a recommendation a person must confirm.</li>
</ol>
${open("guide")}` },
  "innovator/problems": { title: "Problems", desc: "Add problem statements by typing, pasting or uploading a file, then investigate them against a rubric.", body: `<h1>Problems (Innovator mode)</h1>
<p>Bring in problem statements by typing or pasting text, or by choosing a Word, PDF, CSV, JSON, Markdown, text or HTML file up to 10 MB. Each one can then be investigated: four agents read the sources, a rubric engine computes the ruling, and every score points to quoted evidence. A criterion without evidence stays Unknown.</p>
<p>A finished example is on the <a href="/sample">sample result</a> page.</p>
${DEMO}
${open("innovator/problems")}` },
  "evaluator": { title: "Evaluator mode", desc: "Judge competition submissions round by round and check claims against the submitted repository.", body: `<h1>Evaluator mode</h1>
<h2>Run a real evaluation from a program</h2>
<pre>curl -X POST ${ORIGIN}/api/demo/evaluate -H "content-type: application/json" -d '{}'</pre>
<p>An empty body uses a preconfigured round, rubric and sample submission: two texts written by the ReAmplify team, a public GitHub repository used as test material, and four claims, one false on purpose. Send <code>{"repository":"https://github.com/owner/repo","claims":["..."]}</code> to check your own. The repository is downloaded as an archive and only read, never run. The answer lists each claim as partially verified or unverified with the files read, says whether the repository could be read and why not, and ends in a recommendation that is not final. <code>GET ${ORIGIN}/api/demo/evaluate</code> describes the call.</p>
<p>Create a competition, add a round that says which artifacts are required, add a submission (a pitch text and a public repository address), and press Evaluate. Claims in the submission are checked against the repository, anything the round does not require is marked not applicable and costs nothing, and the result is a recommendation that is not final until a named person records a decision.</p>
<p>In a browser, the Evaluator page has a “Run the sample evaluation” button that runs the same evaluation in one step.</p>
${open("evaluator")}` },
  "library": { title: "Shared library", desc: "Public posts collected from Hacker News, Stack Exchange and GitHub, and earlier research that later investigations can reuse.", body: `<h1>Shared library</h1>
<p>Two things are kept so the same work is not paid for twice: short excerpts with links from public posts on Hacker News, Stack Exchange and GitHub issues (no author names), and the public evidence found while researching earlier problems, filed under a neutral one-sentence description. No one's own problem text and no personal data are kept.</p>
<p>Live counts: <a href="/api/library">/api/library</a>. Search: <code>/api/library/search?q=late+invoices</code>.</p>
${open("library")}` },
};
const written = [];
for (const [route, p] of Object.entries(pages)) {
  const title = `${p.title} | ReAmplify`;
  const inner = `<main style="max-width:48rem;margin:2rem auto;padding:0 1rem;font-family:system-ui,sans-serif;line-height:1.5">${nav}${p.body}</main>`;
  let html = shell.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(p.desc)}" />`);
  html = html.replace(/(<link rel="alternate"[^>]*>)/, `<link rel="canonical" href="${ORIGIN}/${route}" />\n    $1`);
  const rootRe = /<div id="root">[\s\S]*?<\/div>\s*<noscript>/;
  if (!rootRe.test(html)) throw new Error("prerender: could not find the root element in dist/index.html");
  html = html.replace(rootRe, () => `<div id="root">${inner}</div>\n    <noscript>`);
  const out = path.join(dist, route, "index.html");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  written.push(`/${route}`);
}
console.log(`prerendered ${written.length} pages: ${written.join(", ")}`);