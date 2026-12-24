/**
 * What the page keeps in the browser's local storage. There is no cookie, no consent record and no banner.
 *
 * - WORKSPACE_KEY: a random code that tells the server which saved work is this browser's, since there is no sign-in.
 *   It travels in the `x-reamplify-workspace` request header. It is strictly necessary for saved work to be found again.
 * - PREFS_KEY: the rubric you used last, so it is preselected next time.
 *
 * The logic works on a plain storage object so it can be tested without a browser.
 */

export const PREFS_KEY = "reamplify.prefs";
export const WORKSPACE_KEY = "reamplify.workspace";
/** Written by an earlier version that asked for cookie consent. Removed when found, since nothing reads it any more. */
const LEGACY_CONSENT_KEY = "reamplify.consent";

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Prefs {
  rubricId?: string;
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

/** The workspace code for this browser. Created on first use and kept. */
export function ensureWorkspace(kv: KV, random: (n: number) => Uint8Array): string {
  kv.removeItem(LEGACY_CONSENT_KEY);
  const existing = kv.getItem(WORKSPACE_KEY);
  if (existing && WORKSPACE_FORMAT.test(existing)) return existing;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = random(32);
  let id = "ws_";
  for (const b of bytes) id += alphabet[b % alphabet.length];
  kv.setItem(WORKSPACE_KEY, id);
  return id;
}

export function readPrefs(kv: KV): Prefs {
  try {
    const raw = kv.getItem(PREFS_KEY);
    const p = raw ? (JSON.parse(raw) as Prefs) : {};
    return p && typeof p === "object" ? { ...(typeof p.rubricId === "string" ? { rubricId: p.rubricId } : {}) } : {};
  } catch {
    return {};
  }
}

export function writePrefs(kv: KV, patch: Prefs): void {
  kv.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(kv), ...patch }));
}

/** Browser storage used by the page. */
export const storage: KV = safeStorage();

/** The code that scopes this browser's saved work. */
export function getWorkspaceId(): string {
  return ensureWorkspace(storage, (n) => crypto.getRandomValues(new Uint8Array(n)));
}
/** Used after all data is deleted, so the next visit starts a new workspace. */
export function forgetWorkspace(): void {
  storage.removeItem(WORKSPACE_KEY);
}

export function savePreference(patch: Prefs): void {
  writePrefs(storage, patch);
}

export function loadPreferences(): Prefs {
  return readPrefs(storage);
}
