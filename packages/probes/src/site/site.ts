import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { runKey, sha256, siteDedupeKey, type ProbeArtifact, type ProbeFact, type ProbeRun } from "../run.js";
import type { ModelPort } from "@reamplify/agents";
import { BlockedAddressError, checkPublicUrl, hostIsPublic } from "./guard.js";
import { FLOW_LIMITS, runFlow } from "./flow.js";
import { runTester, testerFacts } from "./tester.js";

import { SITE_PROBE_VERSION } from "./version.js";
export { SITE_PROBE_VERSION };
const require_ = createRequire(import.meta.url);
export { awsServiceHost, type BackendCall } from "./aws.js";
import { awsServiceHost, type BackendCall } from "./aws.js";
export function summariseBackendCalls(entries: BackendCall[]): { total: number; hosts: string[]; awsHosts: string[]; failedCount: number } {
  const hosts = [...new Set(entries.map((e) => e.host))];
  return { total: entries.length, hosts, awsHosts: hosts.filter((h) => awsServiceHost(h) !== null), failedCount: entries.filter((e) => e.status >= 400 || e.status === 0).length };
}
export { siteDedupeKey };
export interface SiteProbeInput {
  url: string; outDir: string; now?: () => Date;
  /** The main task a first-time visitor should be able to do, from the submission's own description. Needed for the AI testers. */
  task?: string;
  /** AI testers: weak reads text only, strong also sees the screen. Leave out to skip interaction. */
  testers?: { weak?: ModelPort; strong?: ModelPort };
  maxSteps?: number;
  /**
   * The flow tester: works the app's main task, signs in with the team's own demo account or makes a throw-away test account when the
   * form is plain, and checks that the backend answers. Needs the submission's write-up and repository. Leave out to skip it.
   */
  flow?: { writeUp: string; repoUrl: string | null; models: { weak: ModelPort; strong?: ModelPort } };
}

/**
 * Opens a deployed submission in a real browser (Chromium, headless) and records what tools can measure without judgement:
 * whether it loads, how fast, console and page errors, failed requests, accessibility violations (axe-core), sideways scrolling on a
 * phone, broken same-site links, and whether the page shows any text. Screenshots are kept as evidence.
 * Without `flow` or `testers`, nothing is clicked or submitted and no account is created. With `flow`, a tester presses controls, may sign in with the
 * team's demo account and may create one test account (example.com address) when the sign-up form is plain. Every request the page makes must go to a public address.
 */
export async function runSiteProbe(inp: SiteProbeInput): Promise<ProbeRun> {
  const started = (inp.now ?? (() => new Date()))();
  const t0 = performance.now();
  const out = resolve(inp.outDir);
  await mkdir(out, { recursive: true });
  const facts: ProbeFact[] = [], artifacts: ProbeArtifact[] = [], warnings: string[] = [], metrics: Record<string, number> = {};
  const coverage: Record<string, string> = {};
  const base = (status: ProbeRun["status"], extra: Partial<ProbeRun> = {}): ProbeRun => {
    metrics.seconds = Math.round((performance.now() - t0) / 100) / 10;
    return { id: runKey("site", SITE_PROBE_VERSION, sha256(inp.url), {}), probe: "site", probeVersion: SITE_PROBE_VERSION, subject: null, status, coverage, findings: [], facts, artifacts, metrics, warnings, startedAt: started.toISOString(), finishedAt: new Date().toISOString(), modelsUsed: [], ...extra };
  };
  const fact = (id: string, label: string, value: string, status: ProbeFact["status"], evidenceIds: string[] = []) => facts.push({ id, label, value, status, evidenceIds });
  let url: URL;
  try { url = await checkPublicUrl(inp.url); } catch (e) {
    return save(base("unknown", { reason: e instanceof BlockedAddressError ? e.message : `The address could not be checked: ${(e as Error).message}` }));
  }
  let browser: Browser | null = null;
  try {
    browser = await chromium.launch({ headless: true, args: ["--disable-dev-shm-usage"] });
  } catch (e) {
    return save(base("unknown", { reason: `The browser could not start: ${(e as Error).message.split("\n")[0]}` }));
  }
  try {
    // ---- desktop
    const blocked: string[] = [], failed: string[] = [], consoleErrors: string[] = [], pageErrors: string[] = [];
    const desktop = await guarded(browser, { width: 1366, height: 768 }, false, blocked);
    const page = await desktop.newPage();
    page.on("console", (m) => { if (m.type() === "error" && consoleErrors.length < 50) consoleErrors.push(m.text().slice(0, 300)); });
    page.on("pageerror", (e) => { if (pageErrors.length < 50) pageErrors.push(String(e.message ?? e).slice(0, 300)); });
    page.on("requestfailed", (r) => { const why = r.failure()?.errorText ?? ""; if (!why.includes("ERR_BLOCKED_BY_CLIENT") && failed.length < 50) failed.push(`${r.url().slice(0, 200)} (${why})`); });
    const bad: string[] = [], calls: BackendCall[] = [];
    page.on("response", (r) => {
      if (r.status() >= 400 && bad.length < 50) bad.push(`${r.status()} ${r.url().slice(0, 200)}`);
      const rt = r.request().resourceType();
      if ((rt === "fetch" || rt === "xhr") && calls.length < 100) {
        try {
          const u = new URL(r.url());
          const e: BackendCall = { host: u.hostname.toLowerCase(), method: r.request().method(), status: r.status(), path: u.pathname.slice(0, 200) };
          if (!calls.some((c) => c.host === e.host && c.method === e.method && c.path === e.path && c.status === e.status)) calls.push(e);
        } catch { /* a response whose address does not parse is not recorded */ }
      }
    });
    let response, wake: WakeResult<unknown>;
    const nav0 = performance.now();
    try {
      wake = await loadWithWake(() => page.goto(url.toString(), { waitUntil: "load", timeout: 30_000 }));
      response = wake.response as Awaited<ReturnType<Page["goto"]>>;
    } catch (e) {
      fact("loads", "Page loads", `did not load: ${(e as Error).message.split("\n")[0]!.slice(0, 200)}`, "fail");
      coverage.desktop = "the page did not load";
      return save(base("ok", { subject: { source: url.toString(), accessMethod: "public-fetch", sha256: sha256(""), bytes: 0, retrievedAt: started.toISOString() } }));
    }
    const status = response?.status() ?? 0;
    // The page may have been redirected. If it ended on a private address, nothing from it is kept.
    if (!(await hostIsPublic(new URL(page.url()).hostname))) return save(base("unknown", { reason: "The address redirected to a private or local network, so the page was not read." }));
    await page.waitForTimeout(2500); // let client-side apps render and report their errors
    metrics.loadMs = Math.round(performance.now() - nav0);
    const html = await page.content();
    const subject = { source: url.toString(), accessMethod: "public-fetch" as const, sha256: sha256(html), bytes: Buffer.byteLength(html), version: page.url(), retrievedAt: started.toISOString() };
    fact("loads", "Page loads", `${wake.note ?? `HTTP ${status}`}${page.url() !== url.toString() ? `, ended at ${page.url().slice(0, 200)}` : ""}`, status >= 200 && status < 400 ? "pass" : "fail");
    const timing = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined; return n ? { ttfb: Math.round(n.responseStart), dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), transfer: n.transferSize } : null; });
    if (timing) { metrics.ttfbMs = timing.ttfb; metrics.domReadyMs = timing.dcl; metrics.loadEventMs = timing.load; }
    metrics.requests = await page.evaluate(() => performance.getEntriesByType("resource").length + 1);
    fact("speed", "Time to load", timing ? `${(timing.load / 1000).toFixed(1)} s to the load event, ${timing.ttfb} ms to the first byte` : "not measured", !timing ? "unknown" : timing.load <= 3000 ? "pass" : timing.load <= 8000 ? "warn" : "fail");
    const text = await page.evaluate(() => (document.body?.innerText ?? "").replace(/\s+/g, " ").trim());
    metrics.visibleChars = text.length;
    const title = await page.title();
    fact("content", "Shows content", text.length ? `${text.length} characters of visible text; title "${title.slice(0, 120)}"` : "the page shows no text", text.length >= 40 ? "pass" : text.length ? "warn" : "fail");
    artifacts.push(await shot(page, out, "desktop", "screenshot"));
    fact("errors", "Errors while loading", `${pageErrors.length} uncaught script error(s), ${consoleErrors.length} console error(s)`, pageErrors.length ? "fail" : consoleErrors.length ? "warn" : "pass", ["log-errors"]);
    fact("requests", "Failed requests", `${failed.length} failed, ${bad.length} answered with an error status, ${blocked.length} blocked (private address)`, failed.length + bad.length ? "warn" : "pass", ["log-requests"]);
    artifacts.push({ id: "log-errors", kind: "log", text: [...pageErrors.map((e) => `page error: ${e}`), ...consoleErrors.map((e) => `console: ${e}`)].join("\n") || "none" });
    artifacts.push({ id: "log-requests", kind: "log", text: [...failed.map((f) => `failed: ${f}`), ...bad.map((b) => `status: ${b}`), ...blocked.map((b) => `blocked: ${b}`)].join("\n") || "none" });
    {
      const sum = summariseBackendCalls(calls);
      fact("backend", "Backend calls at runtime", sum.total ? `${sum.total} call(s) to ${sum.hosts.length} host(s)${sum.awsHosts.length ? `; AWS: ${sum.awsHosts.join(", ")}` : ""}` : "no fetch or XHR calls seen while the first screen loaded", calls.some((c) => c.status > 0 && c.status < 600) ? "pass" : "unknown", ["log-backend"]);
      artifacts.push({ id: "log-backend", kind: "log", text: calls.map((c) => `${c.method} ${c.host}${c.path} ${c.status} aws:${awsServiceHost(c.host) ?? "-"}`).join("\n") || "none" });
    }    // ---- accessibility
    try {
      await page.addScriptTag({ content: await readFile(require_.resolve("axe-core/axe.min.js"), "utf8") });
      const axe = await page.evaluate(async () => {
        const r = await (window as unknown as { axe: { run: (c?: unknown) => Promise<{ violations: { id: string; impact: string | null; help: string; nodes: unknown[] }[] }> } }).axe.run({ resultTypes: ["violations"] });
        return r.violations.map((v) => ({ id: v.id, impact: v.impact ?? "unknown", help: v.help, nodes: v.nodes.length }));
      });
      const serious = axe.filter((v) => v.impact === "critical" || v.impact === "serious");
      metrics.a11yViolations = axe.length; metrics.a11ySerious = serious.length;
      fact("a11y", "Accessibility (axe-core)", axe.length ? `${axe.length} rule(s) violated, ${serious.length} serious or critical: ${axe.slice(0, 5).map((v) => `${v.id} (${v.impact}, ${v.nodes} element(s))`).join(", ")}` : "no automatic violations found (automatic checks find only part of the problems)", serious.length ? "fail" : axe.length ? "warn" : "pass", ["log-a11y"]);
      artifacts.push({ id: "log-a11y", kind: "log", text: axe.map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes})`).join("\n") || "none" });
      coverage.accessibility = "axe-core on the first screen state";
    } catch (e) {
      fact("a11y", "Accessibility (axe-core)", `could not run: ${(e as Error).message.slice(0, 160)}`, "unknown");
      coverage.accessibility = "could not run (the page may block injected scripts)";
    }
    // ---- same-site links
    let links: string[] = [];
    let linksError: string | null = null;
    try { links = await pageSameSiteLinks(page, url.origin); } catch (e) { linksError = (e as Error).message.split("\n")[0]!.slice(0, 160); }
    const broken: string[] = [];
    for (const l of links) {
      try {
        const u = await checkPublicUrl(l);
        // Redirects are not followed here: a hop is not checked against the guard, so a redirect counts as an answering link.
        const r = await desktop.request.get(u.toString(), { timeout: 10_000, maxRedirects: 0 });
        if (r.status() >= 400) broken.push(`${r.status()} ${l.slice(0, 160)}`);
      } catch (e) { broken.push(`${l.slice(0, 160)} (${(e as Error).message.split("\n")[0]!.slice(0, 80)})`); }
    }
    if (linksError) fact("links", "Same-site links", `could not read the links: ${linksError}`, "unknown");
    else fact("links", "Same-site links", links.length ? `${links.length - broken.length} of ${links.length} checked links answer${broken.length ? `; broken: ${broken.slice(0, 3).join("; ")}` : ""}` : "no same-site links on the first page", broken.length ? "warn" : links.length ? "pass" : "unknown");
    coverage.desktop = "loaded at 1366x768";
    await desktop.close();
    // ---- phone
    const phone = await guarded(browser, { width: 390, height: 844 }, true, blocked);
    const pp = await phone.newPage();
    try {
      await pp.goto(url.toString(), { waitUntil: "load", timeout: 30_000 });
      await pp.waitForTimeout(2000);
      const o = await pp.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, viewport: !!document.querySelector('meta[name="viewport"]') }));
      metrics.phoneOverflowPx = o.over;
      fact("phone", "Fits a phone screen (390 px)", o.over > 4 ? `needs ${o.over} px of sideways scrolling` : "no sideways scrolling", o.over > 4 ? "fail" : "pass", ["phone"]);
      if (!o.viewport) fact("viewport", "Phone viewport tag", "missing: phones show the desktop layout shrunk", "warn");
      artifacts.push(await shot(pp, out, "phone", "screenshot"));
      coverage.phone = "loaded at 390x844";
    } catch (e) {
      fact("phone", "Fits a phone screen (390 px)", `could not load on a phone: ${(e as Error).message.split("\n")[0]!.slice(0, 160)}`, "unknown");
      coverage.phone = "did not load";
    }
    await phone.close();
    // ---- flow tester: the main task, login or sign-up, and the backend answers (its own context, inside the whole-probe deadline)
    const modelsUsed: string[] = [];
    if (inp.flow) {
      const fctx = await guarded(browser, { width: 1366, height: 768 }, false, blocked);
      try {
        const fp = await fctx.newPage();
        const w = await loadWithWake(() => fp.goto(url.toString(), { waitUntil: "load", timeout: 30_000 }));
        if (w.status < 200 || w.status >= 400) coverage.flow = `not run: the page answered HTTP ${w.status}`;
        else {
          await fp.waitForTimeout(1500);
          const fr = await runFlow(fp, { writeUp: inp.flow.writeUp, repoUrl: inp.flow.repoUrl, models: inp.flow.models, outDir: out, deadlineAt: t0 + FLOW_LIMITS.probeSeconds * 1000 });
          facts.push(...fr.facts); artifacts.push(...fr.artifacts); Object.assign(metrics, fr.metrics); modelsUsed.push(...fr.modelsUsed);
          coverage.flow = `${fr.steps.length} action(s), ended ${fr.ended}; wall ${fr.wall.verdict}, flow ${fr.flow.status}`;
        }
      } catch (e) {
        // our failure, never a failed job: both facts stay unknown
        const why = (e as Error).message.split("\n")[0]!.slice(0, 160);
        fact("wall", "Open to an AI scorer (no login wall)", `not decided: the flow tester could not run (${why})`, "unknown");
        fact("flow", "Main flow works, backend included", `not judged: the flow tester could not run (${why})`, "unknown");
        coverage.flow = `could not run: ${why}`;
      } finally { await fctx.close(); }
    }
    // ---- AI testers
    const who = ([["weak", inp.testers?.weak, false], ["strong", inp.testers?.strong, true]] as const).filter((x) => x[1]);
    if (!inp.task || !who.length) coverage.interaction = !who.length ? "not run: no tester models given" : "not run: no task given (the submission's main task is needed)";
    else {
      const parts: string[] = [];
      metrics.testerCalls = 0;
      for (const [name, model, sees] of who) {
        const ctx = await guarded(browser, { width: 1366, height: 768 }, false, blocked);
        const tp = await ctx.newPage();
        let reqs = 0, errs = 0;
        tp.on("request", () => { reqs++; });
        tp.on("pageerror", () => { errs++; });
        tp.on("console", (m) => { if (m.type() === "error") errs++; });
        try {
          await loadWithWake(() => tp.goto(url.toString(), { waitUntil: "load", timeout: 30_000 }));
          await tp.waitForTimeout(1500);
          const r = await runTester(tp, { model: model!, tester: name, task: inp.task, seesScreen: sees, maxSteps: inp.maxSteps ?? 15, requests: () => reqs, errors: () => errs,
            save: async (n, png) => { await writeFile(join(out, `${n}.jpg`), png); artifacts.push({ id: n, kind: "screenshot", path: `${n}.jpg`, sha256: sha256(png) }); return n; } });
          const tf = testerFacts(r);
          facts.push(...tf.facts); artifacts.push(...tf.artifacts);
          metrics.testerCalls += r.calls; metrics[`${name}Steps`] = r.steps.length;
          modelsUsed.push(r.modelId);
          parts.push(`${name} (${r.modelId}): ${r.steps.length} action(s), ${r.outcome}`);
        } catch (e) {
          parts.push(`${name}: could not run (${(e as Error).message.split("\n")[0]!.slice(0, 120)})`);
        } finally { await ctx.close(); }
      }
      coverage.interaction = parts.join("; ");
    }
    return save(base("ok", { subject, modelsUsed: [...new Set(modelsUsed)] }));
  } finally {
    await browser.close();
  }

  async function save(run: ProbeRun): Promise<ProbeRun> {
    await writeFile(join(out, "report.json"), JSON.stringify(run, null, 2));
    return run;
  }
}

/** A browser context where every request is checked against the private-address guard, and downloads, service workers and permissions are off. */
export async function guarded(browser: Browser, viewport: { width: number; height: number }, mobile: boolean, blocked: string[]): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, acceptDownloads: false, serviceWorkers: "block", permissions: [], javaScriptEnabled: true, ignoreHTTPSErrors: false });
  // tsx compiles with esbuild keepNames, which wraps named functions in a __name(...) call. A function sent to page.evaluate carries that call
  // into the page, where __name does not exist ("ReferenceError: __name is not defined"). The trial found this: every run under tsx lost its tester.
  await ctx.addInitScript("if (typeof window.__name !== 'function') window.__name = (f) => f;");
  await ctx.route("**/*", async (route) => {
    const u = route.request().url();
    if (u.startsWith("data:") || u.startsWith("blob:")) return route.continue();
    let host = "";
    try { const p = new URL(u); if (p.protocol !== "http:" && p.protocol !== "https:") throw new Error(); host = p.hostname; } catch { blocked.push(u.slice(0, 120)); return route.abort("blockedbyclient"); }
    if (await hostIsPublic(host)) return route.continue();
    blocked.push(u.slice(0, 120));
    return route.abort("blockedbyclient");
  });
  return ctx;
}
async function shot(page: Page, out: string, id: string, kind: ProbeArtifact["kind"]): Promise<ProbeArtifact> {
  const path = join(out, `${id}.jpg`);
  const buf = await page.screenshot({ path, fullPage: false, type: "jpeg", quality: 60 });
  return { id, kind, path: `${id}.jpg`, sha256: sha256(buf) };
}

/** Keeps only string addresses on the same origin, without fragments, unique, at most 15. SVG links give no string, so they are skipped here. */
export function sameSiteLinks(hrefs: unknown[], origin: string): string[] {
  const strings = hrefs.filter((h): h is string => typeof h === "string");
  return [...new Set(strings.filter((h) => h.startsWith(origin) && !h.includes("#")))].slice(0, 15);
}
/** Reads the links of a page. An SVGAElement's href is an SVGAnimatedString, so its baseVal is read instead of the object. */
export async function pageSameSiteLinks(page: Page, origin: string): Promise<string[]> {
  const hrefs = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => {
    const h = (a as unknown as { href: unknown }).href;
    return typeof h === "string" ? h : (h as { baseVal?: unknown } | null)?.baseVal ?? null;
  }));
  return sameSiteLinks(hrefs, origin);
}
export interface WakeResult<R> { response: R; status: number; /** Set only when a wait happened. */ note: string | null }
const WAKE_STATUSES = [502, 503, 504];
/**
 * Loads a page. A first answer of 502, 503 or 504 often means a sleeping or starting app, so it waits once and loads again.
 * No wait after 200, 404 or a thrown navigation error. A second failure is reported as such, not retried.
 */
export async function loadWithWake<R extends { status(): number } | null>(
  goto: () => Promise<R>,
  opts: { waitMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<WakeResult<R>> {
  const waitMs = opts.waitMs ?? 60_000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const first = await goto();
  const s1 = first?.status() ?? 0;
  if (!WAKE_STATUSES.includes(s1)) return { response: first, status: s1, note: null };
  await sleep(waitMs);
  const second = await goto();
  const s2 = second?.status() ?? 0;
  const secs = Math.round(waitMs / 1000);
  return { response: second, status: s2, note: s2 === s1 ? `HTTP ${s2} twice, ${secs} s apart` : `HTTP ${s2} after waiting ${secs} s (first answer ${s1})` };
}