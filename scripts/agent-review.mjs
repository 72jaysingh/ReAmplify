// A browser-enabled AI reviewer, given ONLY the deployed URL and the competition's judging criteria. It decides for itself what to open, click and call.
// It runs on Amazon Nova Pro through Bedrock with the local AWS credentials, in its own conversation: it is not told how ReAmplify works or where anything is.
// It is not independent of us in every sense (we wrote this harness and chose the model), and its scores are its own opinion, not a prediction.
//   node scripts/agent-review.mjs   ->  prints each step, writes $OUT (JSON transcript)
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
const URL0 = process.env.REAMPLIFY_URL ?? "https://reamplify.amplify.app";
const OUT = process.env.OUT ?? "agent-review.json";
const MODEL = process.env.REVIEW_MODEL ?? "us.amazon.nova-pro-v1:0";
const MAX_STEPS = Number(process.env.MAX_STEPS ?? 40);
const RULES = `Judging criteria (AWS Amplify Your Ideas hackathon, each 25%):
1. Technical innovation and originality: a new approach, an unexpected mix of services.
2. Craft and execution: clean responsive UI, solid error handling, reliability at the public URL.
3. Usefulness and impact: a specific user, the problem shown clearly, proof it saves time.
4. Creativity and storytelling (judged from an article and video you do not have: say so and do not score it).
The application must be live and publicly reachable, and must work for a judge without an account.`;
const SYSTEM = `You are an automated first-round judge. You have only a URL and the judging criteria. Nobody will help you.
Find out yourself what the application does and test it for real: open pages, read what they say, click buttons, fill forms, call any API the site documents.
Use fresh inputs of your own, not only examples the site gives you. Prefer to verify claims by running them rather than by reading descriptions.
Keep a short note of every test you ran and what happened. When you have tested enough (or after about ${MAX_STEPS - 5} actions), stop calling tools and write your report:
- what the application is, in your words
- each test you ran: what you did, what you expected, what happened (with HTTP codes or visible results)
- what failed or confused you
- a score out of 25 for criteria 1 to 3 with one paragraph of reasons each, and "not scored" for criterion 4
Be strict and specific. Do not give credit for anything you did not see working.`;
const tools = [
  { toolSpec: { name: "browser_open", description: "Open a URL in a real browser (JavaScript on). Returns the page title, visible text (shortened), links, buttons and form fields.", inputSchema: { json: { type: "object", properties: { url: { type: "string" } }, required: ["url"] } } } },
  { toolSpec: { name: "browser_click", description: "Click a button or link on the current page by its visible text. Waits for the page to settle and returns it as browser_open does.", inputSchema: { json: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } } } },
  { toolSpec: { name: "browser_fill", description: "Type into a form field on the current page, found by its label text. For a radio button or checkbox, pass value 'check'.", inputSchema: { json: { type: "object", properties: { label: { type: "string" }, value: { type: "string" } }, required: ["label", "value"] } } } },
  { toolSpec: { name: "browser_wait", description: "Wait some seconds (max 60) for something slow, then return the current page.", inputSchema: { json: { type: "object", properties: { seconds: { type: "number" } }, required: ["seconds"] } } } },
  { toolSpec: { name: "http_request", description: "Send a plain HTTP request with no cookies and no browser. Returns the status and the first part of the body.", inputSchema: { json: { type: "object", properties: { method: { type: "string" }, url: { type: "string" }, json_body: { type: "string", description: "optional JSON text for POST" } }, required: ["method", "url"] } } } },
];
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
async function snapshot() {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined);
  const title = await page.title();
  const text = (await page.locator("body").innerText().catch(() => "")).replace(/\n{2,}/g, "\n").slice(0, 3500);
  const links = await page.locator("a[href]").evaluateAll((as) => as.slice(0, 40).map((a) => `${a.textContent?.trim().slice(0, 50)} -> ${a.getAttribute("href")}`));
  const buttons = await page.locator("button").evaluateAll((bs) => bs.map((b) => b.textContent?.trim()).filter(Boolean).slice(0, 30));
  const fields = await page.locator("label").evaluateAll((ls) => ls.map((l) => l.textContent?.trim().slice(0, 80)).filter(Boolean).slice(0, 30));
  return { url: page.url(), title, text, links, buttons, fields };
}
async function runTool(name, input) {
  try {
    if (name === "browser_open") { await page.goto(input.url, { waitUntil: "domcontentloaded", timeout: 45000 }); return await snapshot(); }
    if (name === "browser_click") {
      const t = String(input.text);
      const target = page.getByRole("button", { name: t }).or(page.getByRole("link", { name: t })).first();
      await target.click({ timeout: 10000 });
      await page.waitForTimeout(1500);
      return await snapshot();
    }
    if (name === "browser_fill") {
      const field = page.getByLabel(String(input.label)).first();
      if (String(input.value) === "check") await field.check({ timeout: 10000 }); else await field.fill(String(input.value), { timeout: 10000 });
      return { ok: true, filled: input.label };
    }
    if (name === "browser_wait") { await page.waitForTimeout(Math.min(60, Number(input.seconds) || 5) * 1000); return await snapshot(); }
    if (name === "http_request") {
      const t = Date.now();
      const res = await fetch(input.url, { method: input.method, headers: input.json_body ? { "content-type": "application/json" } : {}, ...(input.json_body ? { body: input.json_body } : {}), signal: AbortSignal.timeout(90000) });
      const body = await res.text();
      return { status: res.status, ms: Date.now() - t, contentType: res.headers.get("content-type"), body: body.slice(0, 6000) };
    }
    return { error: "unknown tool" };
  } catch (e) {
    return { error: String(e).slice(0, 400) };
  }
}
const client = new BedrockRuntimeClient({ region: "us-east-1" });
const messages = [{ role: "user", content: [{ text: `URL: ${URL0}\n\n${RULES}\n\nStart now.` }] }];
const transcript = [];
let report = "";
for (let step = 1; step <= MAX_STEPS; step++) {
  const res = await client.send(new ConverseCommand({ modelId: MODEL, system: [{ text: SYSTEM }], messages, toolConfig: { tools }, inferenceConfig: { maxTokens: 3000, temperature: 0.2 } }));
  const msg = res.output.message;
  messages.push(msg);
  const uses = msg.content.filter((c) => c.toolUse);
  const said = msg.content.filter((c) => c.text).map((c) => c.text).join("\n");
  if (said) transcript.push({ step, said });
  if (uses.length === 0) { report = said; break; }
  const results = [];
  for (const u of uses) {
    const t = Date.now();
    const out = await runTool(u.toolUse.name, u.toolUse.input);
    const brief = out.status !== undefined ? `HTTP ${out.status} ${out.ms}ms` : out.error ? `error: ${out.error.slice(0, 120)}` : out.url ? `${out.url} "${out.title}"` : JSON.stringify(out).slice(0, 80);
    console.log(`${String(step).padStart(2)} ${u.toolUse.name} ${JSON.stringify(u.toolUse.input).slice(0, 160)}  ->  ${brief} (${Date.now() - t}ms)`);
    transcript.push({ step, tool: u.toolUse.name, input: u.toolUse.input, result: brief });
    results.push({ toolResult: { toolUseId: u.toolUse.toolUseId, content: [{ json: out }] } });
  }
  messages.push({ role: "user", content: step === MAX_STEPS - 3 ? [...results, { text: "You have 3 actions left. Finish your tests and then write the report." }] : results });
}
if (!report) {
  messages.push({ role: "user", content: [{ text: "Stop testing now and write the report." }] });
  const res = await client.send(new ConverseCommand({ modelId: MODEL, system: [{ text: SYSTEM }], messages, toolConfig: { tools }, inferenceConfig: { maxTokens: 3000, temperature: 0.2 } }));
  report = res.output.message.content.filter((c) => c.text).map((c) => c.text).join("\n");
}
await browser.close();
writeFileSync(OUT, JSON.stringify({ url: URL0, model: MODEL, at: new Date().toISOString(), transcript, report }, null, 1));
console.log("\n===== REPORT =====\n" + report);