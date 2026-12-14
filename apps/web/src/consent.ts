/**
 * Cookie and browser-storage consent.
 *
 * Three choices, shown with equal weight:
 * - "all":       necessary + preferences
 * - "necessary": necessary only
 * - "none":      reject everything that is not needed just to remember this choice
 *
 * What each allows:
 * - Necessary: the CSRF cookie that protects actions which change data, and the record of this choice itself.
 *   Without the CSRF cookie, actions that change data are blocked. Reading stays available.
 * - Preferences: remembering settings such as the last rubric you used. Optional.
 *
 * This module is plain logic over a storage object, so it can be tested without a browser.
 */

export const CONSENT_KEY = "reamplify.consent";
export const PREFS_KEY = "reamplify.prefs";
export const WORKSPACE_KEY = "reamplify.workspace";

/** Bump this whenever the set of cookies or stored items, or their purposes, changes. Everyone is asked again. */
export const POLICY_VERSION = "2026-12-14";

export type Decision = "all" | "necessary" | "none";

export interface Consent {
  v: 1;
  policy: string;
  decision: Decision;
  decidedAt: string;
}

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Prefs {
  rubricId?: string;
}

/** What is stored, for the cookie settings page and the cookie policy. Keep in step with the code. */
export const STORED_ITEMS = [
  {
    name: "reamplify_csrf",
    kind: "Cookie",
    category: "Necessary",
    purpose: "Protects actions that change data from being triggered by other websites. Set only when you take such an action.",
    duration: "Until you close the browser (session cookie). HttpOnly, SameSite=Strict.",
    setBy: "This site",
  },
  {
    name: WORKSPACE_KEY,
    kind: "Local storage",
    category: "Necessary",
    purpose: "A random code that tells the server which saved work is yours, since there is no sign-in. Without it nothing you add can be found again. Not created if you reject all.",
    duration: "Until you delete your data on the Your data page or clear your browser data.",
    setBy: "This site",
  },
  {
    name: CONSENT_KEY,
    kind: "Local storage",
    category: "Necessary",
    purpose: "Remembers the choice you made here, so you are not asked on every page. It is kept even when you reject all.",
    duration: "Until you clear your browser data, or until this notice changes and we ask again.",
    setBy: "This site",
  },
  {
    name: PREFS_KEY,
    kind: "Local storage",
    category: "Preferences",
    purpose: "Remembers settings you chose, currently the rubric you used last. Stored only if you accept all.",
    duration: "Until you withdraw consent or clear your browser data.",
    setBy: "This site",
  },
] as const;

const DECISIONS: readonly string[] = ["all", "necessary", "none"];

export function readConsent(kv: KV): Consent | null {
  try {
    const raw = kv.getItem(CONSENT_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Partial<Consent>;
    if (c.v !== 1 || typeof c.decision !== "string" || !DECISIONS.includes(c.decision) || typeof c.decidedAt !== "string") return null;
    // A changed notice means the earlier choice no longer covers what is stored. Ask again.
    if (c.policy !== POLICY_VERSION) return null;
    return c as Consent;
  } catch {
    return null;
  }
}

export function saveConsent(kv: KV, decision: Decision, now: Date = new Date()): Consent {
  const consent: Consent = { v: 1, policy: POLICY_VERSION, decision, decidedAt: now.toISOString() };
  kv.setItem(CONSENT_KEY, JSON.stringify(consent));
  // Withdrawing consent removes what it covered, right away.
  if (!allowsPreferences(consent)) kv.removeItem(PREFS_KEY);
  return consent;
}

export function clearConsent(kv: KV): void {
  kv.removeItem(CONSENT_KEY);
  kv.removeItem(PREFS_KEY);
}

/** Strictly necessary storage needs no consent, so it is allowed until the person rejects it. Only an explicit "none" blocks it. */
export const allowsNecessary = (c: Consent | null): boolean => c === null || c.decision === "all" || c.decision === "necessary";
export const allowsPreferences = (c: Consent | null): boolean => c?.decision === "all";

export type BlockReason = "undecided" | "rejected" | "server";

export const COOKIE_SETTINGS_MARKER = "[[cookie-settings]]";

const MESSAGES: Record<BlockReason, string> = {
  undecided: `Choose your cookie settings first. This action changes data, so it needs the necessary cookie. Open ${COOKIE_SETTINGS_MARKER}.`,
  rejected: `You rejected cookies, so this action is blocked. It needs the necessary cookie to stay secure. Reading is still available. To continue, change your choice in ${COOKIE_SETTINGS_MARKER}.`,
  server: `The necessary cookie was not received, so the server refused this action. Check ${COOKIE_SETTINGS_MARKER} and your browser's cookie settings, then try again.`,
};

/** Raised, before any request is sent, when an action needs the necessary cookie and the user has not allowed it. */
export class CookiesRequiredError extends Error {
  constructor(readonly reason: BlockReason) {
    super(MESSAGES[reason]);
  }
}

export function requireNecessary(c: Consent | null): void {
  if (allowsNecessary(c)) return;
  throw new CookiesRequiredError(c === null ? "undecided" : "rejected");
}

export function readPrefs(kv: KV, c: Consent | null): Prefs {
  if (!allowsPreferences(c)) return {};
  try {
    const raw = kv.getItem(PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Prefs) : {};
    return p && typeof p === "object" ? { ...(typeof p.rubricId === "string" ? { rubricId: p.rubricId } : {}) } : {};
  } catch {
    return {};
  }
}

/** Writes a preference only when the user accepted preferences. Returns whether it was stored. */
export function writePrefs(kv: KV, c: Consent | null, patch: Prefs): boolean {
  if (!allowsPreferences(c)) return false;
  kv.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(kv, c), ...patch }));
  return true;
}

/** localStorage can be unavailable (private modes, blocked storage). Fall back to memory so the page still works. */
export function safeStorage(): KV {
  const mem = new Map<string, string>();
  const memory: KV = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, v),
    removeItem: (k) => void mem.delete(k),
  };
  try {
    const s = globalThis.localStorage;
    const probe = "__reamplify_probe__";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return memory;
  }
}

const WORKSPACE_FORMAT = /^ws_[A-Za-z0-9]{22,48}$/;
/**
 * The workspace code that scopes this browser's saved work on the server. Created on first use, only when the person has not
 * rejected storage. Returns null when there is no consent record or it says "none".
 */
export function ensureWorkspace(kv: KV, consent: Consent | null, random: (n: number) => Uint8Array): string | null {
  if (consent?.decision === "none") return null;
  const existing = kv.getItem(WORKSPACE_KEY);
  if (existing && WORKSPACE_FORMAT.test(existing)) return existing;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = random(32);
  let id = "ws_";
  for (const b of bytes) id += alphabet[b % alphabet.length];
  kv.setItem(WORKSPACE_KEY, id);
  return id;
}
