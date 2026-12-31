import { buildPrompt, type ModelPort } from "@reamplify/agents";
import type { Page } from "playwright";
import { sha256, type ProbeArtifact, type ProbeFact } from "../run.js";

/**
 * An AI tester: a model works a live site toward its main task, one action at a time, choosing from a numbered list of the page's
 * visible controls. Two are run: a weak one (text only: the list, no screen) and a strong one (the list and a screenshot each step).
 *
 * What a tool measured is a fact: "pressing X changed nothing: no new page, no request, no visible change". What the tester concluded
 * ("finished the task in 6 steps", "got stuck because ...") is a model's hypothesis and is labelled so. Real people are not replaced.
 *
 * Safety, enforced in code: no typing into password, card or one-time-code fields; nothing labelled delete, pay, buy, subscribe and the
 * like is pressed; typed text is fake test text; at most `maxSteps` actions.
 */
export interface Control { n: number; tag: string; type: string; label: string; href?: string }
export interface TesterStep { n: number; action: string; control?: string; changed: { url: boolean; text: boolean; requests: number; newErrors: number; /** dialogs, new windows, downloads */ other: number }; note?: string; screenshot?: string }
export interface TesterRun { tester: string; modelId: string; task: string; steps: TesterStep[]; outcome: "completed" | "stuck" | "looping" | "out_of_steps" | "error"; reason: string; deadControls: string[]; refused: string[]; invalidChoices: number; calls: number; inputTokens: number; outputTokens: number }

export const RISKY = /\b(delete|remove|pay|payment|buy|purchase|checkout|subscribe|order|donate|unsubscribe|deactivate|close account|transfer|sign ?out|log ?out)\b/i;
export const SECRET_FIELD = /password|card|cvv|cvc|iban|otp|one-time|ssn|passcode|verification|confirmation code|security code|(enter|from|sent).{0,25}code|code.{0,20}(e-?mail|sms|text message|authenticator)|2fa|mfa/i;
export const TEST_TEXT = "ReAmplify test input";

/** Marks the visible, enabled controls on the page with data-rx-id and returns them in reading order (at most 60). */
export async function listControls(page: Page): Promise<Control[]> {
  return page.evaluate(() => {
    document.querySelectorAll("[data-rx-id]").forEach((e) => e.removeAttribute("data-rx-id"));
    const sel = "a[href],button,input:not([type=hidden]),textarea,select,[role=button],[role=link],[role=tab],[role=menuitem],[onclick],summary";
    const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      return r.width > 2 && r.height > 2 && s.visibility !== "hidden" && s.display !== "none" && !(e as HTMLButtonElement).disabled && r.bottom > 0 && r.top < innerHeight * 3;
    }).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left).slice(0, 60);
    return els.map((e, i) => {
      e.setAttribute("data-rx-id", String(i + 1));
      const inp = e as HTMLInputElement;
      const label = (e.getAttribute("aria-label") || e.innerText || inp.placeholder || inp.value || e.getAttribute("title") || inp.name || e.getAttribute("alt") || "").replace(/\s+/g, " ").trim().slice(0, 80);
      return { n: i + 1, tag: e.tagName.toLowerCase(), type: (inp.type || e.getAttribute("role") || "").toLowerCase(), label, ...(e instanceof HTMLAnchorElement ? { href: e.getAttribute("href")?.slice(0, 120) ?? "" } : {}) };
    });
  });
}
export const visibleText = (page: Page) => page.evaluate(() => (document.body?.innerText ?? "").replace(/\s+/g, " ").trim());

const CHARTER = "You are a usability tester of a web app built for a hackathon. You try to complete the app's main task like a first-time visitor, one action per turn, and you report honestly when you are stuck.";
const TASK = (task: string, sees: boolean) => [
  `Your task: ${task}`,
  sees ? "You get a screenshot of the page and a numbered list of its controls." : "You cannot see the screen. You get the page's text and a numbered list of its controls.",
  "Choose exactly one action. Use only control numbers from the current list.",
  `When you type, type "${TEST_TEXT}" or a short fake value of the kind the field asks for (a fake city, the number 3). Never real personal data.`,
  "Say done with result completed when the page shows the task's outcome, or result stuck when you cannot make progress. Explain in one sentence.",
].join("\n");
const OUTPUT = `{"thought":"one short sentence","action":{"type":"click|type|enter|select|scroll|back|done","n":3,"text":"for type/select","result":"completed|stuck (for done)","reason":"for done"}}` + "\nclick: press a control. type: fill a text field. enter: press Enter in a text field (to submit what you typed). select: choose an option in a dropdown.";
export const TEXT_FIELD = (c: Control) => (c.tag === "input" && !["checkbox", "radio", "button", "submit", "reset", "file", "image", "range", "color"].includes(c.type)) || c.tag === "textarea";
/** Which actions fit which control. A mismatch (select on a button) is refused as an invalid choice and the tester is asked again. */
export function fits(a: { type: string }, c: Control | undefined): boolean {
  if (a.type === "done" || a.type === "scroll" || a.type === "back") return true;
  if (!c) return false;
  if (a.type === "click") return true;
  if (a.type === "type" || a.type === "enter") return TEXT_FIELD(c);
  if (a.type === "select") return c.tag === "select";
  return false;
}

interface Action { type: string; n?: number; text?: string; result?: string; reason?: string }
function parse(text: string): Action | null {
  try { const a = text.indexOf("{"), b = text.lastIndexOf("}"); const o = JSON.parse(text.slice(a, b + 1)) as { action?: Action }; return o.action && typeof o.action.type === "string" ? o.action : null; } catch { return null; }
}

/** Counts what happens outside the page itself: dialogs (dismissed automatically), new windows, downloads (refused). Each is a response to the press. */
export function sideEffects(page: Page): () => number {
  let n = 0;
  page.on("dialog", (d) => { n++; void d.dismiss().catch(() => undefined); });
  page.on("popup", () => { n++; });
  page.on("download", () => { n++; });
  return () => n;
}
export async function runTester(page: Page, o: { model: ModelPort; tester: string; task: string; seesScreen: boolean; maxSteps?: number; shotDir?: string; requests: () => number; errors: () => number; save?: (name: string, png: Buffer) => Promise<string> }): Promise<TesterRun> {
  const other = sideEffects(page);
  const repeats: string[] = [];
  const startUrl = page.url();
  const run: TesterRun = { tester: o.tester, modelId: o.model.id, task: o.task, steps: [], outcome: "out_of_steps", reason: `Stopped after ${o.maxSteps ?? 15} actions.`, deadControls: [], refused: [], invalidChoices: 0, calls: 0, inputTokens: 0, outputTokens: 0 };
  const history: string[] = [];
  for (let step = 1; step <= (o.maxSteps ?? 15); step++) {
    const controls = await listControls(page);
    const text = (await visibleText(page)).slice(0, 2500);
    const png = o.seesScreen ? await page.screenshot({ type: "jpeg", quality: 70 }) : null;
    const p = buildPrompt({ charter: CHARTER, task: TASK(o.task, o.seesScreen), outputDescription: OUTPUT, data: [
      { id: "page", label: `Page at ${page.url().slice(0, 150)}`, text: o.seesScreen ? text.slice(0, 800) : text },
      { id: "controls", label: "Controls", text: controls.map((c) => `${c.n}. ${c.tag}${c.type ? `[${c.type}]` : ""} "${c.label}"${c.href ? ` -> ${c.href}` : ""}`).join("\n") || "none" },
      { id: "history", label: "Your earlier actions", text: history.join("\n") || "none yet" },
    ] });
    let action: Action | null = null;
    for (let tryN = 0; tryN < 2 && !action; tryN++) {
      run.calls++;
      const res = await o.model.generate({ system: p.system, user: tryN ? `${p.user}\n\nYour last reply was invalid. Reply with the JSON only, using a control number from the list.` : p.user, ...(png ? { images: [{ bytes: new Uint8Array(png), format: "jpeg" as const }] } : {}), maxTokens: 400, temperature: 0 });
      run.inputTokens += res.inputTokens ?? 0; run.outputTokens += res.outputTokens ?? 0;
      run.modelId = res.modelId; // the model that actually answered (a remote role or a fallback chain names the real one)
      const a = parse(res.text);
      if (a && fits(a, controls.find((c) => c.n === a.n))) action = a;
      else run.invalidChoices++;
    }
    if (!action) { run.outcome = "error"; run.reason = "The tester gave no valid action twice."; break; }
    if (action.type === "done") { run.outcome = action.result === "completed" ? "completed" : "stuck"; run.reason = String(action.reason ?? "").slice(0, 300) || "No reason given."; break; }
    const c = controls.find((x) => x.n === action!.n);
    const label = c ? `${c.tag} "${c.label}"` : undefined;
    // safety rules, in code
    if (c && (RISKY.test(c.label) || (action.type !== "click" && SECRET_FIELD.test(`${c.type} ${c.label}`)))) {
      run.refused.push(`${action.type} on ${label}`);
      history.push(`${step}. ${action.type} ${label}: refused by the test rules (risky or secret field); choose something else`);
      continue;
    }
    // For a press, the pointer rests on the control first, so the before and after screenshots share its hover style.
    if (action.type === "click" && c) { await page.locator(`[data-rx-id="${c.n}"]`).first().hover({ timeout: 3000 }).catch(() => undefined); await page.waitForTimeout(200); }
    const before = { url: page.url(), text: sha256(await visibleText(page)), req: o.requests(), err: o.errors(), other: other(), value: c && TEXT_FIELD(c) ? await page.locator(`[data-rx-id="${c.n}"]`).first().inputValue().catch(() => "") : "", pixels: action.type === "click" ? sha256(await page.screenshot()) : "" };
    let note: string | undefined;
    try {
      const loc = c ? page.locator(`[data-rx-id="${c.n}"]`).first() : null;
      if (action.type === "click" && loc) await loc.click({ timeout: 5000 });
      else if ((action.type === "type" || action.type === "select") && loc) {
        const value = String(action.text ?? TEST_TEXT).slice(0, 60);
        if (c!.tag === "select") await loc.selectOption({ label: value }).catch(() => loc.selectOption({ index: 1 }));
        else await loc.fill(value, { timeout: 5000 });
      } else if (action.type === "enter" && loc) await loc.press("Enter", { timeout: 5000 });
      else if (action.type === "scroll") await page.mouse.wheel(0, 700);
      else if (action.type === "back") await page.goBack({ timeout: 10_000 }).catch(() => undefined);
      await page.waitForTimeout(1500);
    } catch (e) { note = `the action failed: ${(e as Error).message.split("\n")[0]!.slice(0, 120)}`; }
    const valueNow = c && TEXT_FIELD(c) ? await page.locator(`[data-rx-id="${c.n}"]`).first().inputValue().catch(() => "") : "";
    const changed = { url: page.url() !== before.url, text: sha256(await visibleText(page)) !== before.text || valueNow !== before.value, requests: o.requests() - before.req, newErrors: o.errors() - before.err, other: other() - before.other };
    // A press that changed nothing at all: same address, same text, no request, and the same pixels on screen. Measured, not judged.
    // An animation can make a dead control look alive; a working control can never be reported dead.
    if (action.type === "click" && c && !note && !changed.url && !changed.text && changed.requests === 0 && changed.other === 0 && c.tag !== "input" && c.tag !== "select" && c.tag !== "textarea" && sha256(await page.screenshot()) === before.pixels) run.deadControls.push(label!);
    const shot = o.save && png ? await o.save(`${o.tester}-step${step}`, png) : undefined;
    run.steps.push({ n: step, action: action.type, ...(label ? { control: label } : {}), changed, ...(note ? { note } : {}), ...(shot ? { screenshot: shot } : {}) });
    const effect = note ?? (changed.url ? "a new page opened" : changed.other ? "a dialog, window or download followed" : changed.text ? "the page changed" : changed.requests ? "a request was sent, nothing visible changed" : "nothing changed");
    history.push(`${step}. ${action.type}${label ? ` ${label}` : ""}${action.text ? ` "${String(action.text).slice(0, 40)}"` : ""}: ${effect}${changed.newErrors ? `, ${changed.newErrors} new error(s)` : ""}`);
    // The same action with no effect three times in a row: the tester is looping. Stopping is measured, not the model's choice.
    const sig = `${action.type}|${action.n ?? ""}|${action.text ?? ""}`;
    const noEffect = !changed.url && !changed.text && !changed.requests && !changed.other;
    repeats.push(noEffect ? sig : "");
    if (repeats.length >= 3 && repeats.slice(-3).every((s) => s && s === sig)) { run.outcome = "looping"; run.reason = `Stopped by ReAmplify: the tester repeated the same action (${action.type}${label ? ` on ${label}` : ""}) three times with no effect.`; break; }
  }
  run.deadControls = await confirmDead(page, startUrl, [...new Set(run.deadControls)], o.requests, other);
  return run;
}

/**
 * A control is reported as doing nothing only if a second press, on a freshly loaded page, also changes nothing: same address, text and
 * pixels, no request, no dialog, window or download. A control the second load does not show is dropped (it may need earlier steps).
 */
export async function confirmDead(page: Page, startUrl: string, labels: string[], requests: () => number, other: () => number): Promise<string[]> {
  const confirmed: string[] = [];
  for (const label of labels) {
    try {
      await page.goto(startUrl, { waitUntil: "load", timeout: 30_000 });
      await page.waitForTimeout(1200);
      const c = (await listControls(page)).find((x) => `${x.tag} "${x.label}"` === label);
      if (!c) continue;
      const loc = page.locator(`[data-rx-id="${c.n}"]`).first();
      await loc.hover({ timeout: 3000 });
      await page.waitForTimeout(200);
      const b = { url: page.url(), text: sha256(await visibleText(page)), px: sha256(await page.screenshot()), r: requests(), o: other() };
      await loc.click({ timeout: 5000 });
      await page.waitForTimeout(1500);
      if (page.url() === b.url && sha256(await visibleText(page)) === b.text && requests() === b.r && other() === b.o && sha256(await page.screenshot()) === b.px) confirmed.push(label);
    } catch { /* not confirmed */ }
  }
  return confirmed;
}

/** The facts a tester run supports, and its own conclusion labelled as a model hypothesis. */
export function testerFacts(r: TesterRun): { facts: ProbeFact[]; artifacts: ProbeArtifact[] } {
  const id = `tester-${r.tester}`;
  const facts: ProbeFact[] = [
    { id: `${id}-dead`, label: `Controls that did nothing (${r.tester} tester)`, value: r.deadControls.length ? `${[...new Set(r.deadControls)].join("; ")}: pressed twice, the second time on a freshly loaded page, and no page, request, dialog, download or visible change followed` : "every control pressed did something", status: r.deadControls.length ? "warn" : "pass", evidenceIds: [id] },
    { id: `${id}-outcome`, label: `${r.tester} tester's own verdict (model hypothesis, not evidence)`, value: `${r.outcome === "completed" ? "says it completed" : r.outcome === "stuck" ? "says it got stuck" : r.outcome === "looping" ? "was stopped for looping" : r.outcome === "error" ? "could not act" : "ran out of steps"} after ${r.steps.length} action(s): ${r.reason}`, status: "unknown", evidenceIds: [id] },
  ];
  const errs = r.steps.reduce((a, s) => a + s.changed.newErrors, 0);
  if (errs) facts.push({ id: `${id}-errors`, label: `Errors during the ${r.tester} tester's actions`, value: `${errs} new script or console error(s) while acting`, status: "fail", evidenceIds: [id] });
  const log = [`task: ${r.task}`, `model: ${r.modelId}`, ...r.steps.map((s) => `${s.n}. ${s.action}${s.control ? ` ${s.control}` : ""} -> url ${s.changed.url ? "changed" : "same"}, text ${s.changed.text ? "changed" : "same"}, ${s.changed.requests} request(s)${s.changed.other ? `, ${s.changed.other} dialog/window/download` : ""}${s.changed.newErrors ? `, ${s.changed.newErrors} error(s)` : ""}${s.note ? ` (${s.note})` : ""}`), ...r.refused.map((x) => `refused: ${x}`), `outcome: ${r.outcome}: ${r.reason}`];
  return { facts, artifacts: [{ id, kind: "log", text: log.join("\n") }] };
}
