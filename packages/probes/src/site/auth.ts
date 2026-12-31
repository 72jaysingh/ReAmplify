import { randomBytes, randomInt } from "node:crypto";
import type { Page } from "playwright";

/**
 * Login, sign-up and login-wall rules for the AI tester. The model never sees or types a secret: code finds the form, fills it by
 * field class and submits. A sign-up is made only on a plain form (name, email, password, terms box) with an example.com address.
 */
export type FieldClass = "username" | "email" | "name" | "password" | "confirm" | "terms" | "phone" | "payment" | "invite_code" | "otp" | "personal" | "ignored" | "unknown";
export interface FormField { idx: number; tag: string; type: string; name: string; id: string; label: string; placeholder: string; autocomplete: string; required: boolean }
export interface AuthForm {
  hasPassword: boolean; fields: FormField[]; submitLabel: string; hasSubmit: boolean;
  /** The page offers only "Continue with Google/GitHub/..." and no password form. */
  thirdPartyOnly: boolean; thirdParty: string[];
  mode: "signup" | "login" | "unknown";
  /** A visible link or button that probably opens a sign-up form (outside the password form). */
  signUpLink: string | null;
  url: string;
}
export type IneligibleCode = "phone" | "payment" | "invite_code" | "otp" | "third_party_only" | "personal_data";
export type Eligibility = { result: "eligible" } | { result: "ineligible"; code: IneligibleCode; reason: string } | { result: "unknown"; reason: string };

const text = (f: FormField) => `${f.name} ${f.id} ${f.label} ${f.placeholder} ${f.autocomplete}`.toLowerCase();
export function classifyField(f: FormField): FieldClass {
  const t = text(f), type = f.type.toLowerCase();
  if (["hidden", "submit", "button", "image", "reset", "search"].includes(type)) return "ignored";
  if (type === "password") return /confirm|repeat|again|re-?type|verify/.test(t) ? "confirm" : "password";
  if (type === "checkbox") return /terms|agree|privacy|policy|consent|conditions|remember|keep me|stay signed|newsletter|updates/.test(t) ? "terms" : "unknown";
  if (/card|cvv|cvc|iban|expir|billing|credit|debit/.test(t)) return "payment";
  if (/otp|one.?time|verification code|2fa|sms code|authenticator|security code/.test(t)) return "otp";
  if (/invite|referral|access code|promo|beta code|license|licence|coupon|voucher/.test(t)) return "invite_code";
  if (type === "tel" || /phone|mobile|\btel\b|whatsapp/.test(t)) return "phone";
  if (type === "email" || /e-?mail/.test(t)) return "email";
  if (/address|street|zip|postal|birth|dob|ssn|passport|national id|gender|company|city|country/.test(t)) return "personal";
  if (/user ?name|user ?id|login|handle|nick/.test(t)) return "username";
  if (/full ?name|first ?name|last ?name|given|family|display ?name|\bname\b/.test(t)) return "name";
  return "unknown";
}
const ALWAYS_INELIGIBLE: Partial<Record<FieldClass, IneligibleCode>> = { payment: "payment", otp: "otp" };
const SKIPPABLE: Partial<Record<FieldClass, IneligibleCode>> = { phone: "phone", invite_code: "invite_code", personal: "personal_data" };
/**
 * Whether a sign-up form may be filled. Allowed: user name, email, name, password, confirmation, a terms box. Ineligible (team side):
 * phone, payment, invite code, one-time code, only third-party sign-in, personal data. A field that cannot be placed is `unknown` (ours).
 * A phone, invite or personal-data field the form does not mark as required is left empty, so it does not make the form ineligible.
 */
export function signUpEligibility(form: Pick<AuthForm, "fields" | "hasPassword" | "thirdPartyOnly">): Eligibility {
  if (form.thirdPartyOnly) return { result: "ineligible", code: "third_party_only", reason: "the page offers only sign-in with another service" };
  const classes = form.fields.map((f) => ({ f, c: classifyField(f) }));
  for (const { f, c } of classes) {
    const always = ALWAYS_INELIGIBLE[c];
    if (always) return { result: "ineligible", code: always, reason: `the form asks for ${always === "payment" ? "payment details" : "a one-time code"} ("${f.label || f.name}")` };
  }
  if (!form.hasPassword) return { result: "unknown", reason: "no password form was found" };
  for (const { f, c } of classes) {
    const code = SKIPPABLE[c];
    if (code && f.required) return { result: "ineligible", code, reason: `the form requires ${code === "phone" ? "a phone number" : code === "invite_code" ? "an invite or access code" : "personal data"} ("${f.label || f.name}")` };
  }
  const odd = classes.find(({ f, c }) => c === "unknown" && (f.required || f.type === "radio" || f.type === "file"));
  if (odd) return { result: "unknown", reason: `a field could not be placed ("${odd.f.label || odd.f.name || odd.f.type}")` };
  return { result: "eligible" };
}

export interface TestAccount { email: string; username: string; name: string; password: string }
const POOL = { upper: "ABCDEFGHJKLMNPQRSTUVWXYZ", lower: "abcdefghijkmnpqrstuvwxyz", digit: "23456789", symbol: "!@#$%^*-_+=" };
export function makeTestAccount(): TestAccount {
  const hex = () => randomBytes(4).toString("hex");
  const all = Object.values(POOL).join("");
  const chars = [...Object.values(POOL).map((p) => p[randomInt(p.length)]!), ...Array.from({ length: 16 }, () => all[randomInt(all.length)]!)];
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j]!, chars[i]!]; }
  return { email: `reamplify-${hex()}@example.com`, username: `rxtest${hex()}`, name: "ReAmplify test", password: chars.join("") };
}

/** Identity providers a credential must never be typed into. */
export const THIRD_PARTY_IDENTITY_HOSTS = ["accounts.google.com", "appleid.apple.com", "github.com", "facebook.com", "login.microsoftonline.com", "login.live.com", "twitter.com", "x.com", "linkedin.com", "discord.com", "gitlab.com", "login.salesforce.com", "okta.com", "auth0.com"];
export function isThirdPartyIdentityUrl(url: string): boolean {
  try { const h = new URL(url).hostname.toLowerCase(); return THIRD_PARTY_IDENTITY_HOSTS.some((s) => h === s || h.endsWith(`.${s}`)); } catch { return true; }
}

export const AUTH_PATH = /\/(log-?in|sign-?in|sign-?up|register|auth|account\/login)(\/|$|\?)|login/i;
export const VERIFY_TEXT = /verify your e-?mail|check your (inbox|e-?mail)|we('| ha)ve sent|confirmation (code|e-?mail|link)|enter the (verification |confirmation )?code|verification code|confirm your e-?mail/i;
export const SIGNUP_LINK = /sign ?up|register|create (an |your )?account|join( now)?\b/i;

/** Reads the password form on the current page. Marks its fields with data-rx-auth so they can be addressed. */
export async function readAuthForm(page: Page): Promise<AuthForm> {
  return page.evaluate(() => {
    document.querySelectorAll("[data-rx-auth],[data-rx-auth-submit],[data-rx-signup-link]").forEach((e) => { e.removeAttribute("data-rx-auth"); e.removeAttribute("data-rx-auth-submit"); e.removeAttribute("data-rx-signup-link"); });
    const vis = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== "hidden" && s.display !== "none"; };
    const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const pw = [...document.querySelectorAll<HTMLInputElement>("input[type=password]")].filter(vis);
    const tp = [...document.querySelectorAll<HTMLElement>("a,button,[role=button]")].filter(vis).map((e) => clean(e.innerText || e.getAttribute("aria-label"))).filter((t) => /(continue|sign ?(in|up)|log ?in|login)\s+with\s+(google|github|apple|facebook|microsoft|twitter|linkedin|discord)/i.test(t));
    let container: Element | null = null;
    if (pw[0]) {
      container = pw[0].closest("form");
      if (!container) { let p: Element | null = pw[0].parentElement; while (p && p !== document.body && p.querySelectorAll("input").length < 2) p = p.parentElement; container = p ?? document.body; }
    }
    const fields: { idx: number; tag: string; type: string; name: string; id: string; label: string; placeholder: string; autocomplete: string; required: boolean }[] = [];
    let submitLabel = "", hasSubmit = false;
    if (container) {
      [...container.querySelectorAll<HTMLInputElement>("input,select,textarea")].filter(vis).forEach((e) => {
        const idx = fields.length + 1;
        e.setAttribute("data-rx-auth", String(idx));
        const byFor = e.id ? clean(document.querySelector(`label[for="${CSS.escape(e.id)}"]`)?.textContent) : "";
        fields.push({ idx, tag: e.tagName.toLowerCase(), type: (e.type || "").toLowerCase(), name: e.name || "", id: e.id || "", label: clean(e.getAttribute("aria-label")) || byFor || clean(e.closest("label")?.textContent), placeholder: e.placeholder || "", autocomplete: e.autocomplete || "", required: e.required || e.getAttribute("aria-required") === "true" });
      });
      const btns = [...container.querySelectorAll<HTMLElement>("button,input[type=submit],[role=button]")].filter(vis);
      const sub = btns.find((b) => (b as HTMLButtonElement).type === "submit") ?? btns[btns.length - 1];
      if (sub) { sub.setAttribute("data-rx-auth-submit", "1"); submitLabel = clean(sub.innerText || (sub as HTMLInputElement).value || sub.getAttribute("aria-label")); hasSubmit = true; }
    }
    const ctext = container ? clean((container as HTMLElement).innerText).toLowerCase() + " " + submitLabel.toLowerCase() : "";
    const confirmCount = fields.filter((f) => f.type === "password").length;
    const mode = !container ? "unknown" : confirmCount >= 2 || /sign ?up|register|create (an |your )?account|join/.test(submitLabel.toLowerCase()) ? "signup" : /log ?in|sign ?in|login/.test(submitLabel.toLowerCase()) ? "login" : /sign ?up|register|create account/.test(ctext) ? "signup" : "unknown";
    let link: string | null = null;
    for (const e of [...document.querySelectorAll<HTMLElement>("a,button,[role=button],[role=tab]")].filter(vis)) {
      if (container?.contains(e) && e.getAttribute("data-rx-auth-submit")) continue;
      const t = clean(e.innerText || e.getAttribute("aria-label"));
      if (t && t.length < 40 && /sign ?up|register|create (an |your )?account|join( now)?\b/i.test(t) && !/with\s+(google|github|apple|facebook)/i.test(t)) { e.setAttribute("data-rx-signup-link", "1"); link = t; break; }
    }
    return { hasPassword: pw.length > 0, fields, submitLabel, hasSubmit, thirdPartyOnly: pw.length === 0 && tp.length > 0, thirdParty: tp.slice(0, 4), mode, signUpLink: link, url: location.href.slice(0, 200) };
  }) as Promise<AuthForm>;
}

export type SignUpResult = "success" | "verification_required" | "refused" | "ineligible" | "unknown" | "skipped";
export type LoginResult = "accepted" | "rejected" | "skipped";
export interface AuthAttempt<R> { result: R; note: string }
const fieldLoc = (page: Page, f: FormField) => page.locator(`[data-rx-auth="${f.idx}"]`).first();
async function submit(page: Page, form: AuthForm, passwordField: FormField | undefined): Promise<void> {
  if (form.hasSubmit) await page.locator("[data-rx-auth-submit]").first().click({ timeout: 5000 });
  else if (passwordField) await fieldLoc(page, passwordField).press("Enter", { timeout: 5000 });
  await page.waitForTimeout(2500);
}
const passwordVisible = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>("input[type=password]")].some((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== "hidden"; }));
const bodyText = (page: Page) => page.evaluate(() => (document.body?.innerText ?? "").replace(/\s+/g, " ").trim());
const errorText = (page: Page) => page.evaluate(() => { const e = [...document.querySelectorAll<HTMLElement>("[role=alert],.error,.errors,[class*=error],[class*=invalid]")].map((x) => (x.innerText || "").replace(/\s+/g, " ").trim()).find((t) => t); return (e ?? "").slice(0, 120); });

/** Signs in with the team's own demo credentials. The password goes into the password field only, on a page that is not an identity provider. */
export async function attemptLogin(page: Page, demo: { username: string; password: string }): Promise<AuthAttempt<LoginResult>> {
  if (isThirdPartyIdentityUrl(page.url())) return { result: "skipped", note: "the page is an identity provider, credentials are not typed there" };
  const form = await readAuthForm(page);
  const pwf = form.fields.find((f) => classifyField(f) === "password");
  if (!form.hasPassword || !pwf) return { result: "skipped", note: "no password form on this page" };
  try {
    for (const f of form.fields) {
      const c = classifyField(f);
      if (c === "email" || c === "username") await fieldLoc(page, f).fill(demo.username, { timeout: 5000 });
      else if (c === "password") await fieldLoc(page, f).fill(demo.password, { timeout: 5000 });
    }
    const before = page.url();
    await submit(page, form, pwf);
    const still = await passwordVisible(page);
    return still ? { result: "rejected", note: `the form stayed after the demo login${(await errorText(page)) ? `: "${await errorText(page)}"` : ""}` } : { result: "accepted", note: page.url() !== before ? "the page changed after the demo login" : "the password form went away after the demo login" };
  } catch (e) { return { result: "skipped", note: `the login form could not be used: ${(e as Error).message.split("\n")[0]!.slice(0, 120)}` }; }
}

/** Creates one throw-away account on an eligible form. Nothing about the password is returned. */
export async function attemptSignUp(page: Page, account: TestAccount): Promise<AuthAttempt<SignUpResult> & { eligibility: Eligibility }> {
  if (isThirdPartyIdentityUrl(page.url())) return { result: "skipped", note: "the page is an identity provider", eligibility: { result: "unknown", reason: "identity provider" } };
  const form = await readAuthForm(page);
  if (form.mode === "login") return { result: "skipped", note: "this is a login form, not a sign-up form", eligibility: { result: "unknown", reason: "login form" } };
  const eligibility = signUpEligibility(form);
  if (eligibility.result === "ineligible") return { result: "ineligible", note: eligibility.reason, eligibility };
  if (eligibility.result === "unknown") return { result: "unknown", note: eligibility.reason, eligibility };
  const pwf = form.fields.find((f) => classifyField(f) === "password");
  try {
    for (const f of form.fields) {
      const c = classifyField(f), loc = fieldLoc(page, f);
      if (c === "email") await loc.fill(account.email, { timeout: 5000 });
      else if (c === "username") await loc.fill(account.username, { timeout: 5000 });
      else if (c === "name") await loc.fill(account.name, { timeout: 5000 });
      else if (c === "password" || c === "confirm") await loc.fill(account.password, { timeout: 5000 });
      else if (c === "terms" && f.type === "checkbox" && !/remember|keep me|stay signed|newsletter|updates/.test(text(f))) await loc.check({ timeout: 5000 }).catch(() => undefined);
    }
    await submit(page, form, pwf);
    const body = await bodyText(page);
    const otp = await page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>("input")].some((e) => /otp|one-time|verification|code/i.test(`${e.name} ${e.id} ${e.autocomplete} ${e.placeholder}`) && e.getBoundingClientRect().width > 2));
    if (VERIFY_TEXT.test(body) || otp) return { result: "verification_required", note: `after sign-up the page asks for e-mail or code verification: "${(VERIFY_TEXT.exec(body)?.[0] ?? "a code field appeared").slice(0, 80)}"`, eligibility };
    if (await passwordVisible(page)) { const err = await errorText(page); return { result: "refused", note: `the sign-up form stayed${err ? `: "${err}"` : ""}`, eligibility }; }
    return { result: "success", note: "the sign-up form went away with no error shown", eligibility };
  } catch (e) { return { result: "unknown", note: `the sign-up form could not be used: ${(e as Error).message.split("\n")[0]!.slice(0, 120)}`, eligibility }; }
}

export interface WallEvidence {
  /** How the tester ended. A model's word: it only makes the tool signals matter. */
  ended: "completed" | "stuck" | "needs_login" | "other";
  /** S1: a visible password field on the page the tester ended on. */
  passwordField: boolean;
  /** S2: the final path is an auth path, or the app redirected from another path to one. */
  authPath: boolean;
  /** S3: calls answered 401 or 403 before any login of ours. Support only. */
  authCalls: number;
  /** The main flow produced evidence (outcome seen by tools). */
  flowEvidence: boolean;
  demo: "none" | "untried" | "accepted" | "rejected";
  signUp: "absent" | "ineligible" | "success" | "refused" | "verification_required" | "unknown";
}
export interface WallVerdict { verdict: "wall" | "open" | "unknown"; reason: string }
/** Whether an AI scorer is stopped by a login with no way in. Tool signals decide; the model's word alone never does. */
export function detectWall(e: WallEvidence): WallVerdict {
  if (e.flowEvidence) return { verdict: "open", reason: "the main flow produced a visible result" };
  if (e.demo === "accepted" || e.signUp === "success") return { verdict: "open", reason: e.demo === "accepted" ? "the team's demo account got in" : "a throw-away sign-up got in" };
  const signal = e.passwordField || e.authPath || e.signUp === "verification_required";
  if (e.signUp !== "verification_required" && e.ended !== "needs_login" && e.ended !== "stuck") return { verdict: "unknown", reason: "the tester did not end at a login page" };
  if (!signal) return { verdict: "unknown", reason: "the tester said it needs a login, but no password field or login address was seen" };
  if (e.demo === "rejected") return { verdict: "unknown", reason: "the team's demo account was rejected: the rules do not say what that means" };
  if (e.demo === "untried") return { verdict: "unknown", reason: "the team gave a demo account that was not tried (a limit was reached)" };
  if (e.signUp === "refused") return { verdict: "unknown", reason: "the sign-up was refused (for example the test address was not accepted): not decided" };
  if (e.signUp === "unknown") return { verdict: "unknown", reason: "the sign-up form could not be judged or used" };
  const support = e.authCalls ? `; ${e.authCalls} call(s) answered 401 or 403` : "";
  const why = e.signUp === "verification_required" ? "sign-up needs e-mail or code verification" : e.signUp === "ineligible" ? "sign-up asks for data a test account cannot give" : "no demo account and no sign-up form";
  return { verdict: "wall", reason: `a login page with no way in: ${why}${support}` };
}
