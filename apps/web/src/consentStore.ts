import { useEffect, useState } from "react";
import { WORKSPACE_KEY, ensureWorkspace, clearConsent, readConsent, readPrefs, safeStorage, saveConsent, writePrefs, type Consent, type Decision, type Prefs } from "./consent";

/** Browser storage used for the consent record and preferences. Falls back to memory if storage is blocked. */
export const storage = safeStorage();

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const currentConsent = (): Consent | null => readConsent(storage);

/** Server-side necessary cookie: remove it when the user withdraws consent. Best effort. */
async function removeServerCookie(): Promise<void> {
  try {
    await fetch("/api/csrf/clear", { method: "POST", credentials: "same-origin" });
  } catch {
    // The server may be unreachable. The cookie is a session cookie and goes when the browser closes.
  }
}

export function chooseConsent(decision: Decision): Consent {
  const c = saveConsent(storage, decision);
  if (decision === "none") void removeServerCookie();
  notify();
  return c;
}

/** The code that scopes this browser's saved work, or null when storage was rejected. */
export function getWorkspaceId(): string | null {
  return ensureWorkspace(storage, currentConsent(), (n) => crypto.getRandomValues(new Uint8Array(n)));
}
/** Used after all data is deleted, so the next visit starts a new workspace. */
export function forgetWorkspace(): void {
  storage.removeItem(WORKSPACE_KEY);
}
export function resetConsent(): void {
  clearConsent(storage);
  void removeServerCookie();
  notify();
}

export function savePreference(patch: Prefs): boolean {
  return writePrefs(storage, currentConsent(), patch);
}

export function loadPreferences(): Prefs {
  return readPrefs(storage, currentConsent());
}

export function useConsent(): Consent | null {
  const [c, setC] = useState<Consent | null>(currentConsent);
  useEffect(() => {
    const l = () => setC(currentConsent());
    listeners.add(l);
    window.addEventListener("storage", l);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", l);
    };
  }, []);
  return c;
}
