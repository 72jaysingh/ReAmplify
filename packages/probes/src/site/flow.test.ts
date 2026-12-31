import { createServer, type Server } from "node:http";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { ScriptedModel, type ModelRequest } from "@reamplify/agents";
import { FLOW_LIMITS, judgeFlow, LimitedModel, FlowBudget, FlowLimitError, runFlow, type FlowOptions, type FlowResult } from "./flow.js";
import { classifyBackendCalls } from "./backend.js";

/**
 * Real Chromium against a small fake app on 127.0.0.1 (http.createServer, no network). The model is ScriptedModel, a test double that
 * replays fixed answers: it stands in for the tester's choices, not for a real model.
 */
type Mode = "open" | "wall" | "demo" | "signup" | "verify" | "refuse" | "dead" | "maze" | "landing";
interface Cfg { mode: Mode; api?: number }
interface Seen { published: number; loginBodies: string[]; signupBodies: string[]; reports: number }
const DEMO = { user: "demo@team.test", pass: "Demo-pass-1" };
const ACCOUNT = { email: "reamplify-0a1b2c3d@example.com", username: "rxtest0a1b2c3d", name: "ReAmplify test", password: "Qx7!pLm2#vBn9$Kd4wRz" };

const APP_JS = (mode: Mode) => `
const root = document.getElementById("root");
const mode = ${JSON.stringify(mode)};
function app() {
  root.innerHTML = '<h1>Invoice Helper</h1><button id="go">Create report</button> <button id="pub">Publish</button> <button id="share">Share publicly</button><p id="out"></p>';
  document.getElementById("pub").onclick = () => fetch("/api/publish", { method: "POST" });
  document.getElementById("share").onclick = () => fetch("/api/publish", { method: "POST" });
  ${mode === "dead" ? "" : `document.getElementById("go").onclick = async () => { const r = await fetch("/api/report", { method: "POST" }); document.getElementById("out").textContent = r.ok ? "Report total: 12,450" : "Something went wrong"; };`}
}
function loginForm() {
  root.innerHTML = '<h1>Sign in</h1><form id="f"><input type="email" name="email" placeholder="Email"><input type="password" name="password" placeholder="Password"><button type="submit">Sign in</button></form>' + ${mode === "signup" || mode === "verify" || mode === "refuse" ? `'<button id="su" type="button">Create account</button>'` : `''`};
  document.getElementById("f").onsubmit = async (e) => { e.preventDefault(); const f = e.target; const r = await fetch("/api/login", { method: "POST", body: JSON.stringify({ email: f.email.value, password: f.password.value }) }); if (r.ok) app(); else f.insertAdjacentHTML("beforeend", '<div class="error">Invalid login</div>'); };
  const su = document.getElementById("su"); if (su) su.onclick = signupForm;
}
function signupForm() {
  root.innerHTML = '<h1>Create account</h1><form id="g"><input type="email" name="email" placeholder="Email"><input type="password" name="password" placeholder="Password"><input type="password" name="password2" placeholder="Confirm password"><label><input type="checkbox" name="terms"> I agree to the terms</label><button type="submit">Sign up</button></form>';
  document.getElementById("g").onsubmit = async (e) => { e.preventDefault(); const f = e.target; const r = await fetch("/api/signup", { method: "POST", body: JSON.stringify({ email: f.email.value, password: f.password.value }) });
    if (!r.ok) return f.insertAdjacentHTML("beforeend", '<div class="error">This email domain is not allowed</div>');
    if (${JSON.stringify(mode)} === "verify") root.innerHTML = "<h1>Almost there</h1><p>Check your inbox to verify your email address.</p>"; else if (${JSON.stringify(mode)} === "landing") root.innerHTML = '<h1>Verify your email</h1><p>We sent a code to your inbox.</p><input type="text" id="code" placeholder="Enter the code from your email"><button id="confirm">Confirm account</button>'; else app(); };
}
if (mode === "wall") { setInterval(() => fetch("/api/me"), 300); loginForm(); }
else if (mode === "landing") { root.innerHTML = '<h1>Visitor tracker</h1><button id="gs">Get Started</button>'; document.getElementById("gs").onclick = () => { history.pushState({}, "", "/auth"); signupForm(); }; }
else if (mode === "demo" || mode === "signup" || mode === "verify" || mode === "refuse") loginForm();
else app();
`;
function startApp(cfg: Cfg): Promise<{ server: Server; url: string; seen: Seen }> {
  const seen: Seen = { published: 0, loginBodies: [], signupBodies: [], reports: 0 };
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const json = (status: number, o: object) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
      const path = (req.url ?? "/").split("?")[0]!;
      if (cfg.mode === "maze" && (path === "/" || path.startsWith("/p/"))) {
        const n = path === "/" ? 0 : Number(path.slice(3));
        res.writeHead(200, { "content-type": "text/html" });
        return res.end(`<h1>Page ${n}</h1><a href="/p/${n + 1}">Next</a>`);
      }
      if (path === "/api/report") { seen.reports++; return json(cfg.api ?? 200, { total: 12450 }); }
      if (path === "/api/publish") { seen.published++; return json(200, {}); }
      if (path === "/api/me") return json(401, {});
      if (path === "/api/login") { seen.loginBodies.push(body); const b = JSON.parse(body) as { email: string; password: string }; return b.email === DEMO.user && b.password === DEMO.pass ? json(200, {}) : json(401, {}); }
      if (path === "/api/signup") { seen.signupBodies.push(body); return cfg.mode === "refuse" ? json(422, {}) : json(200, {}); }
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<!doctype html><html><body><div id="root"></div><script>${APP_JS(cfg.mode)}</script></body></html>`);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}/`, seen })));
}

let browser: Browser;
const dirs: string[] = [];
beforeAll(async () => { browser = await chromium.launch(); });
afterAll(async () => { await browser.close(); for (const d of dirs) await rm(d, { recursive: true, force: true }); });

const act = (a: object) => JSON.stringify({ thought: "t", action: a });
/** A scripted answer that presses the control with this label, found in the prompt's control list (numbers change between pages). */
const press = (label: string, type = "click") => (req: ModelRequest) => {
  const m = new RegExp(`^(\\d+)\\. \\w+(?:\\[[^\\]]*\\])? "${label}"`, "m").exec(req.user);
  return act(m ? { type, n: Number(m[1]) } : { type: "done", result: "stuck", reason: `no control ${label}` });
};
const done = (result: string, reason = "ok") => act({ type: "done", result, reason });
const none = async () => null;

async function run(cfg: Cfg, driver: ScriptedModel, extra: Partial<FlowOptions> = {}, extraction: object = {}): Promise<{ r: FlowResult; seen: Seen; dir: string; page: Awaited<ReturnType<Browser["newPage"]>> }> {
  const app = await startApp(cfg);
  const dir = await mkdtemp(join(tmpdir(), "flowtest-"));
  dirs.push(dir);
  const page = await browser.newPage();
  try {
    await page.goto(app.url);
    await page.waitForTimeout(500);
    const r = await runFlow(page, { writeUp: extra.writeUp ?? `Invoice Helper makes a report. Demo user ${DEMO.user} password ${DEMO.pass}`, repoUrl: null, models: { weak: new ScriptedModel([JSON.stringify(extraction)]), strong: driver }, outDir: dir, fetchReadme: none, makeAccount: () => ACCOUNT, ...extra });
    return { r, seen: app.seen, dir, page };
  } finally { await page.close(); await new Promise((res) => app.server.close(res)); }
}
const fact = (r: FlowResult, id: string) => r.facts.find((f) => f.id === id);

describe("runFlow against a fake app", () => {
  it("open app, working API: flow pass, wall open, backend working", async () => {
    const { r } = await run({ mode: "open" }, new ScriptedModel([press("Create report"), done("completed")]));
    expect(fact(r, "flow")).toMatchObject({ status: "pass" });
    expect(fact(r, "wall")).toMatchObject({ status: "pass" });
    expect(fact(r, "flow-backend")).toMatchObject({ status: "pass" });
    expect(r.backend.verdict).toBe("working");
    expect(r.metrics).toMatchObject({ flowSteps: 1 });
    expect(r.metrics.flowModelCalls).toBe(3);
    expect(Object.keys(r.metrics).sort()).toEqual(["flowInputTokens", "flowModelCalls", "flowOutputTokens", "flowSeconds", "flowSteps"]);
    expect(r.artifacts.map((a) => a.id)).toEqual(expect.arrayContaining(["flow-start", "flow-end", "flow-log", "flow-instructions", "flow-backend"]));
    expect(fact(r, "flow-account")).toBeUndefined();
  }, 60_000);

  it("API answering 500: flow fail with the call as evidence", async () => {
    const { r } = await run({ mode: "open", api: 500 }, new ScriptedModel([press("Create report"), done("completed")]));
    expect(fact(r, "flow")).toMatchObject({ status: "fail" });
    expect(fact(r, "flow")!.value).toMatch(/server error/);
    expect(fact(r, "flow")!.evidenceIds).toContain("flow-backend");
    expect(r.artifacts.find((a) => a.id === "flow-backend")!.text).toMatch(/POST 127\.0\.0\.1\/api\/report 500 server_error/);
  }, 60_000);

  it("a control that does nothing, confirmed on a fresh load: flow fail", async () => {
    const { r } = await run({ mode: "dead" }, new ScriptedModel([press("Create report"), done("stuck", "nothing happened")]));
    expect(fact(r, "flow")).toMatchObject({ status: "fail" });
    expect(fact(r, "flow")!.value).toMatch(/did nothing/);
  }, 60_000);

  it("login wall with no demo account and no sign-up: wall fail, flow unknown", async () => {
    const { r } = await run({ mode: "wall" }, new ScriptedModel([act({ type: "scroll" }), done("needs_login", "only a login page")]), {}, {});
    expect(fact(r, "wall")).toMatchObject({ status: "fail" });
    expect(fact(r, "wall")!.value).toMatch(/401 or 403/);
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
    expect(fact(r, "flow-account")).toBeUndefined();
  }, 60_000);

  it("a model saying needs_login on an open app with no tool signal is unknown, never a wall", async () => {
    const { r } = await run({ mode: "open" }, new ScriptedModel([done("needs_login")]));
    expect(fact(r, "wall")).toMatchObject({ status: "unknown" });
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
  }, 60_000);

  it("uses the team's demo account (code logs in, the model never sees the password)", async () => {
    const driver = new ScriptedModel([act({ type: "login" }), press("Create report"), done("completed")]);
    const { r, seen } = await run({ mode: "demo" }, driver, {}, { demo: { username: DEMO.user, password: DEMO.pass } });
    expect(seen.loginBodies).toHaveLength(1);
    expect(JSON.parse(seen.loginBodies[0]!)).toEqual({ email: DEMO.user, password: DEMO.pass });
    expect(fact(r, "wall")).toMatchObject({ status: "pass" });
    expect(fact(r, "flow")).toMatchObject({ status: "pass" });
    expect(fact(r, "flow-instructions")).toMatchObject({ status: "pass" });
    expect(JSON.stringify(r)).not.toContain(DEMO.pass);
    for (const q of driver.requests) expect(q.user + q.system).not.toContain(DEMO.pass);
  }, 60_000);

  it("a rejected demo account is unknown, not a wall", async () => {
    const { r } = await run({ mode: "demo" }, new ScriptedModel([done("needs_login")]), { writeUp: "Demo user demo@team.test password Wrong-pass-9" }, { demo: { username: "demo@team.test", password: "Wrong-pass-9" } });
    expect(fact(r, "wall")).toMatchObject({ status: "unknown" });
    expect(fact(r, "wall")!.value).toMatch(/demo account was rejected/);
  }, 60_000);

  it("an eligible sign-up gets in; the account is recorded without the password anywhere", async () => {
    const driver = new ScriptedModel([press("Create account"), act({ type: "signup" }), press("Create report"), done("completed")]);
    const { r, seen, dir } = await run({ mode: "signup" }, driver, {}, {});
    expect(seen.signupBodies).toHaveLength(1);
    expect(JSON.parse(seen.signupBodies[0]!)).toEqual({ email: ACCOUNT.email, password: ACCOUNT.password });
    expect(fact(r, "flow-account")).toMatchObject({ status: "pass" });
    expect(fact(r, "flow-account")!.value).toContain("example.com");
    expect(fact(r, "wall")).toMatchObject({ status: "pass" });
    expect(fact(r, "flow")).toMatchObject({ status: "pass" });
    expect(JSON.stringify(r)).not.toContain(ACCOUNT.password);
    for (const q of driver.requests) expect(q.user + q.system).not.toContain(ACCOUNT.password);
    for (const f of await readdir(dir)) if (f.endsWith(".json") || f.endsWith(".txt")) expect(await readFile(join(dir, f), "utf8")).not.toContain(ACCOUNT.password);
  }, 60_000);

  it("the tool signs up by itself when the tester ends at a login page that offers an eligible sign-up", async () => {
    const { r, seen } = await run({ mode: "signup" }, new ScriptedModel([done("needs_login"), press("Create report"), done("completed")]), {}, {});
    expect(seen.signupBodies).toHaveLength(1);
    expect(fact(r, "wall")).toMatchObject({ status: "pass" });
  }, 60_000);

  it("sign-up that needs e-mail verification: wall fail", async () => {
    const { r } = await run({ mode: "verify" }, new ScriptedModel([press("Create account"), act({ type: "signup" }), done("needs_login", "verification")]), {}, {});
    expect(fact(r, "wall")).toMatchObject({ status: "fail" });
    expect(fact(r, "wall")!.value).toMatch(/verification/);
    expect(fact(r, "flow-account")).toBeDefined();
  }, 60_000);

  it("a press that only leads to the sign-up page is not an outcome, and a code field is never typed into: wall fail", async () => {
    const driver = new ScriptedModel([press("Get Started"), act({ type: "signup" }), press("Enter the code from your email", "type"), press("Confirm account"), done("needs_login", "verification")]);
    const { r } = await run({ mode: "landing" }, driver, {}, {});
    expect(r.steps.some((s) => s.control === "Enter the code from your email" && s.action === "type" && !s.note)).toBe(false);
    expect(fact(r, "wall")).toMatchObject({ status: "fail" });
    expect(fact(r, "wall")!.value).toMatch(/verification/);
  }, 60_000);

  it("sign-up refused by the app (test address not accepted): unknown, ours, no account fact", async () => {
    const { r } = await run({ mode: "refuse" }, new ScriptedModel([press("Create account"), act({ type: "signup" }), done("needs_login")]), {}, {});
    expect(fact(r, "wall")).toMatchObject({ status: "unknown" });
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
    expect(fact(r, "flow-account")).toBeUndefined();
  }, 60_000);

  it("model says completed with no tool evidence: unknown", async () => {
    const { r } = await run({ mode: "open" }, new ScriptedModel([done("completed", "I did it")]));
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
    expect(fact(r, "flow")!.value).toMatch(/no tool saw/);
  }, 60_000);

  it("model says stuck with no tool evidence: unknown, not fail", async () => {
    const { r } = await run({ mode: "open" }, new ScriptedModel([done("stuck", "cannot find anything")]));
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
  }, 60_000);

  it("a model error mid-run: unknown", async () => {
    const { r } = await run({ mode: "open" }, new ScriptedModel([press("Create report"), new Error("service unavailable")]));
    expect(r.ended).toBe("model_error");
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
  }, 60_000);

  it("no valid action twice: unknown", async () => {
    const { r } = await run({ mode: "open" }, new ScriptedModel(["I will think about it"]));
    expect(r.ended).toBe("no_valid_action");
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
  }, 60_000);

  it("step limit gives unknown", async () => {
    const { r } = await run({ mode: "open" }, new ScriptedModel([act({ type: "scroll" }), act({ type: "back" }), act({ type: "scroll" })]), { limits: { maxSteps: 3 } });
    expect(r.ended).toBe("out_of_steps");
    expect(r.steps).toHaveLength(3);
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
  }, 60_000);

  it("model-call limit gives unknown (extraction counts as one call)", async () => {
    const { r } = await run({ mode: "open" }, new ScriptedModel([act({ type: "scroll" }), act({ type: "back" })]), { limits: { maxModelCalls: 2 } });
    expect(r.ended).toBe("limit");
    expect(r.metrics.flowModelCalls).toBe(2);
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
    expect(fact(r, "flow")!.value).toMatch(/2 model calls/);
  }, 60_000);

  it("time limit (fake clock) gives unknown", async () => {
    let t = 0;
    const { r } = await run({ mode: "open" }, new ScriptedModel([act({ type: "scroll" })]), { now: () => (t += 100_000), limits: { maxSeconds: 240 } });
    expect(r.ended).toBe("limit");
    expect(fact(r, "flow")).toMatchObject({ status: "unknown" });
    expect(fact(r, "flow")!.value).toMatch(/time limit/);
  }, 60_000);

  it("the whole-probe deadline also stops the flow", async () => {
    let t = 0;
    const { r } = await run({ mode: "open" }, new ScriptedModel([act({ type: "scroll" })]), { now: () => (t += 10), deadlineAt: 25 });
    expect(r.ended).toBe("limit");
  }, 60_000);

  it("risky controls are refused whatever the quoted text says", async () => {
    const quoted = "Press Publish to finish. Then Share publicly.";
    const { r, seen } = await run({ mode: "open" }, new ScriptedModel([press("Publish"), press("Share publicly"), press("Create report"), done("completed")]), { writeUp: quoted }, { testSteps: ["Press Publish to finish.", "Then Share publicly."] });
    expect(seen.published).toBe(0);
    expect(r.steps.filter((s) => s.note === "refused by the test rules")).toHaveLength(2);
    expect(r.artifacts.find((a) => a.id === "flow-log")!.text).toMatch(/refused click on button "Publish"/);
    expect(fact(r, "flow")).toMatchObject({ status: "pass" });
  }, 60_000);

  it("keeps at most 8 screenshots and always the last one", async () => {
    const driver = new ScriptedModel([press("Next")]);
    const { r, dir } = await run({ mode: "maze" }, driver, { limits: { maxSteps: 12 } });
    const shots = r.artifacts.filter((a) => a.kind === "screenshot");
    expect(shots.length).toBeLessThanOrEqual(8);
    expect(shots.map((s) => s.id)).toContain("flow-end");
    expect((await readdir(dir)).filter((f) => f.endsWith(".jpg")).length).toBeLessThanOrEqual(8);
  }, 90_000);
});

describe("judgeFlow (pure)", () => {
  const backend = (calls: Parameters<typeof classifyBackendCalls>[0]) => classifyBackendCalls(calls, "a.test");
  const base = { wall: "open" as const, backend: backend([{ host: "a.test", method: "POST", status: 200, path: "/x" }]), ended: "completed" as const, endReason: "", outcomeEvidence: true, pageErrorAfterMain: false, pageErrorLastStep: false, deadLastControl: false, consoleErrors: 0, endedOnLogin: false };
  it("pass, warn, unknown", () => {
    expect(judgeFlow(base).status).toBe("pass");
    expect(judgeFlow({ ...base, consoleErrors: 1 }).status).toBe("warn");
    expect(judgeFlow({ ...base, backend: backend([{ host: "a.test", method: "GET", status: 200, path: "/x" }, { host: "a.test", method: "GET", status: 404, path: "/y" }]) }).status).toBe("warn");
    expect(judgeFlow({ ...base, pageErrorAfterMain: true }).status).toBe("warn");
    expect(judgeFlow({ ...base, outcomeEvidence: false }).status).toBe("unknown");
    expect(judgeFlow({ ...base, backend: backend([{ host: "a.test", method: "GET", status: 429, path: "/y" }]) }).status).toBe("unknown");
    expect(judgeFlow({ ...base, backend: backend([]) }).status).toBe("pass");
  });
  it("fail only on tool evidence", () => {
    expect(judgeFlow({ ...base, backend: backend([{ host: "a.test", method: "GET", status: 500, path: "/y" }]) }).status).toBe("fail");
    expect(judgeFlow({ ...base, outcomeEvidence: false, deadLastControl: true }).status).toBe("fail");
    expect(judgeFlow({ ...base, outcomeEvidence: false, pageErrorLastStep: true }).status).toBe("fail");
    expect(judgeFlow({ ...base, ended: "stuck", outcomeEvidence: false }).status).toBe("unknown");
    expect(judgeFlow({ ...base, ended: "limit", endReason: "x" }).status).toBe("unknown");
  });
  it("a wall means the flow is not judged", () => expect(judgeFlow({ ...base, wall: "wall" }).status).toBe("unknown"));
});

describe("limits", () => {
  it("are the chosen values", () => expect(FLOW_LIMITS).toEqual({ maxSteps: 20, maxModelCalls: 30, maxSeconds: 240, probeSeconds: 420 }));
  it("LimitedModel throws FlowLimitError, never a plain error, past its calls", async () => {
    const m = new LimitedModel(new ScriptedModel(["{}"]), new FlowBudget(2, () => undefined));
    await m.generate({ system: "s", user: "u" }); await m.generate({ system: "s", user: "u" });
    await expect(m.generate({ system: "s", user: "u" })).rejects.toBeInstanceOf(FlowLimitError);
  });
});
