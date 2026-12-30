// Real-browser check of the UI against a RUNNING server (which serves apps/web/dist). It makes no model calls and writes nothing but its own
// workspace's data, so it is safe to run against a local server or the preview.
//   npm run build:web ; npm start ; npm run e2e:browser          (REAMPLIFY_URL=https://... to aim it elsewhere)
// It covers: the landing (skeleton gone, tree drawn), every ported page at 1440 and 390 px (heading, no sideways scroll), the Library search,
// the Data page (export, delete locked until the phrase), the Operator page's Lab controls, the Lab's Top 100 tab, and the console staying clean.
// The model-backed flows (investigate, evaluate) are covered by `npm run smoke:models` and the Lab batch, not here.
import { chromium } from "playwright";
const base = process.env.REAMPLIFY_URL ?? "http://127.0.0.1:8787";
const errors = [];
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };
const browser = await chromium.launch();
async function fresh(width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const p = await ctx.newPage();
  p.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text().slice(0, 160)}`));
  p.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
  return { ctx, p };
}
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const seen = (loc, ms = 10000) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);

// ---- Landing
{
  const { ctx, p } = await fresh();
  await p.goto(base + "/", { waitUntil: "networkidle" });
  check("landing: the loading skeleton is gone", (await p.locator(".sk").count()) === 0);
  check("landing: the headline shows", await seen(p.getByRole("heading", { name: /Put ideas/ })));
  check("landing: the hero tree is drawn on a canvas", (await p.locator("#tree canvas").count()) === 1);
  check("landing: the old layer stack is gone", (await p.locator("#stack").count()) === 0);
  // Leaving the landing for another page by clicking the menu must not blank the app (a stop function once threw while the tree was torn down).
  for (const [link, heading] of [["Library", /Shared/], ["Evaluator", /Competitions/], ["Innovator", /Problem workspace/]]) {
    await p.goto(base + "/", { waitUntil: "networkidle" });
    await p.waitForTimeout(1500);
    await p.getByRole("link", { name: link, exact: true }).first().click();
    check(`landing: the ${link} link opens its page`, await seen(p.getByRole("heading", { name: heading }), 10000));
  }
  await p.goto(base + "/", { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);  await p.hover("#tree");
  await p.waitForTimeout(1200);
  check("landing: hovering the tree shows its labels", await p.locator("#tree[aria-pressed=true]").count() === 1);
  await ctx.close();
}
// ---- Every ported page, at desktop and phone width
const PAGES = [
  ["#/legal/privacy", /Privacy/], ["#/legal/terms", /Terms/], ["#/legal/ai", /AI/], ["#/settings", /Your/], ["#/guide", /Testing/], ["#/library", /Shared/],
  ["#/lab", /Live Evaluation Lab|Lab/], ["#/evaluator", /Competitions/], ["#/innovator/problems", /Problem workspace/], ["#/sample", /Sample|Late|invoice/i], ["#/operator", /Operator/],
];
for (const width of [1440, 390]) {
  const { ctx, p } = await fresh(width);
  for (const [route, name] of PAGES) {
    await p.goto(base + "/" + route, { waitUntil: "networkidle" });
    await p.waitForTimeout(700);
    check(`${route} @${width}: a heading shows`, await seen(p.getByRole("heading", { name }), 8000));
    check(`${route} @${width}: no sideways scroll`, (await sideways(p)) <= 1);
  }
  await ctx.close();
}
// ---- Header and footer links reach the pages
{
  const { ctx, p } = await fresh();
  await p.goto(base + "/#/legal/privacy", { waitUntil: "networkidle" });
  check("the footer links to the legal pages and the data page", (await p.locator("footer a").count()) >= 8);
  check("privacy policy says what happens if the project changes or ends", await seen(p.getByText(/changes or ends/i)));
  await ctx.close();
}
// ---- Library
{
  const { ctx, p } = await fresh();
  await p.goto(base + "/#/library", { waitUntil: "networkidle" });
  check("library: search is locked below three letters", await p.locator("#find button").first().isDisabled());
  await p.locator("#term").fill("invoices");
  check("library: search unlocks at three letters", await p.locator("#find button").first().isEnabled());
  await p.locator("#term").press("Enter");
  check("library: a search answers (results or a no-match note)", await seen(p.locator("#results").getByText(/posts found|No matches/), 15000));
  check("library: the earlier-research tab opens", await (async () => { await p.getByRole("button", { name: "Earlier research" }).click(); return seen(p.locator("#research")); })());
  await ctx.close();
}
// ---- Data
{
  const { ctx, p } = await fresh();
  await p.goto(base + "/#/settings", { waitUntil: "networkidle" });
  check("data: the stored records are counted", await seen(p.locator("#counts div")));
  const [download] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }), p.getByRole("button", { name: /download my data/i }).click()]);
  check("data: the export downloads a file", (download.suggestedFilename() ?? "").endsWith(".json"), download.suggestedFilename());
  check("data: delete stays disabled until the phrase is typed", await p.locator("#del").isDisabled());
  await p.locator("#phrase").fill("DELETE MY DATA");
  check("data: delete unlocks with the phrase", await p.locator("#del").isEnabled());
  await ctx.close();
}
// ---- Lab: the Top 100 tab
{
  const { ctx, p } = await fresh();
  await p.goto(base + "/#/lab", { waitUntil: "networkidle" });
  const tab = p.getByRole("button", { name: /Top 100/ });
  check("lab: a Top 100 tab exists", await seen(tab));
  await tab.click();
  check("lab: the Top 100 tab says it is an AI result, not criticism", await seen(p.getByText(/AI result, not criticism/)));
  await ctx.close();
}
// ---- Operator: the Lab controls (nothing is run)
{
  const { ctx, p } = await fresh();
  await p.goto(base + "/#/operator", { waitUntil: "networkidle" });
  check("operator: the Live Lab section asks for a token", await seen(p.getByLabel("Lab token")));
  check("operator: Continue stays disabled until a token is typed", await p.getByRole("button", { name: "Continue" }).first().isDisabled());
  await p.getByLabel("Lab token").fill("not-a-real-token");
  await p.getByRole("button", { name: "Continue" }).first().click();
  check("operator: with a token the controls show", await seen(p.getByRole("button", { name: "Fetch new entries" })) && await seen(p.getByRole("button", { name: "Review new and changed" })));
  await ctx.close();
}
check("no console errors on any page", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
process.exit(failed.length ? 1 : 0);
