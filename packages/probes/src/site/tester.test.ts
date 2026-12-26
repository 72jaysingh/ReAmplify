import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { ScriptedModel } from "@reamplify/agents";
import { listControls, runTester, testerFacts } from "../index.js";
// A real browser on a page written for this test (no network). The model is ScriptedModel, a test double that replays fixed answers.
const PAGE = `<!doctype html><html><body style="background:#fff">
<h1>Invoice Helper</h1>
<button id="dead">Calculate</button>
<button onclick="document.getElementById('out').textContent='Total: 12,450'">Show total</button>
<button onclick="document.body.style.background='#000'">Dark mode</button>
<button onclick="document.body.innerHTML='gone'">Delete account</button>
<button onclick="alert('Saved')">Save draft</button>
<input type="password" placeholder="Password">
<p id="out"></p></body></html>`;
let browser: Browser;
beforeAll(async () => { browser = await chromium.launch(); });
afterAll(async () => { await browser.close(); });
const page = async () => { const p = await browser.newPage(); await p.goto("data:text/html," + encodeURIComponent(PAGE)); return p; };
const num = async (p: Awaited<ReturnType<typeof page>>, label: string) => (await listControls(p)).find((c) => c.label === label)!.n;
describe("AI tester", () => {
  it("lists visible controls with numbers and labels", async () => {
    const p = await page();
    const c = await listControls(p);
    expect(c.map((x) => x.label)).toEqual(["Calculate", "Show total", "Dark mode", "Delete account", "Save draft", "Password"]);
    expect(c[5]).toMatchObject({ tag: "input", type: "password" });
  });
  it("measures a dead button, keeps a visual-only button alive, refuses risky controls and invented numbers", async () => {
    const p = await page();
    const n = { dead: await num(p, "Calculate"), total: await num(p, "Show total"), dark: await num(p, "Dark mode"), del: await num(p, "Delete account"), pw: await num(p, "Password") };
    const act = (a: object) => JSON.stringify({ thought: "t", action: a });
    const model = new ScriptedModel([
      act({ type: "click", n: n.dead }),
      act({ type: "click", n: n.del }),
      act({ type: "type", n: n.pw, text: "hunter2" }),
      act({ type: "click", n: 99 }), act({ type: "click", n: n.dark }),
      act({ type: "select", n: n.dark }), act({ type: "click", n: await num(p, "Save draft") }),
      act({ type: "click", n: n.total }),
      act({ type: "done", result: "completed", reason: "The total is shown." }),
    ]);
    const r = await runTester(p, { model, tester: "weak", task: "See an invoice total", seesScreen: false, requests: () => 0, errors: () => 0 });
    expect(r.outcome).toBe("completed");
    expect(r.deadControls).toEqual(['button "Calculate"']);
    expect(r.refused).toEqual(['click on button "Delete account"', 'type on input "Password"']);
    expect(r.invalidChoices).toBe(2);
    // the page is reloaded afterwards to confirm the dead button, so the steps are the record of what happened
    expect(r.steps.find((s) => s.control === 'button "Show total"')!.changed.text).toBe(true);
    expect(r.steps.find((s) => s.control === 'button "Save draft"')!.changed.other).toBe(1);
    expect(await p.locator("input[type=password]").inputValue()).toBe("");
    const f = testerFacts(r);
    expect(f.facts.find((x) => x.id === "tester-weak-dead")).toMatchObject({ status: "warn" });
    expect(f.facts.find((x) => x.id === "tester-weak-outcome")!.label).toMatch(/model hypothesis/);
  }, 60_000);
  it("stops a tester that repeats an action with no effect", async () => {
    const p = await page();
    const dead = await num(p, "Calculate");
    const model = new ScriptedModel([JSON.stringify({ action: { type: "click", n: dead } })]);
    const r = await runTester(p, { model, tester: "weak", task: "t", seesScreen: false, requests: () => 0, errors: () => 0 });
    expect(r.outcome).toBe("looping");
    expect(r.steps).toHaveLength(3);
    expect(r.reason).toMatch(/three times with no effect/);
  }, 60_000);
  it("sends the screenshot only to the tester that sees the screen", async () => {
    const p = await page();
    const model = new ScriptedModel([JSON.stringify({ action: { type: "done", result: "stuck", reason: "x" } })]);
    await runTester(p, { model, tester: "strong", task: "t", seesScreen: true, requests: () => 0, errors: () => 0 });
    expect(model.requests[0]!.images?.length).toBe(1);
    const blind = new ScriptedModel([JSON.stringify({ action: { type: "done", result: "stuck", reason: "x" } })]);
    await runTester(await page(), { model: blind, tester: "weak", task: "t", seesScreen: false, requests: () => 0, errors: () => 0 });
    expect(blind.requests[0]!.images).toBeUndefined();
    expect(blind.requests[0]!.user).toMatch(/<<DATA [a-f0-9]+ id="controls"/);
  }, 60_000);
});
