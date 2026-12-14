import { describe, expect, it } from "vitest";
import {
  CONSENT_KEY,
  COOKIE_SETTINGS_MARKER,
  CookiesRequiredError,
  POLICY_VERSION,
  PREFS_KEY,
  WORKSPACE_KEY,
  ensureWorkspace,
  STORED_ITEMS,
  allowsNecessary,
  allowsPreferences,
  clearConsent,
  readConsent,
  readPrefs,
  requireNecessary,
  saveConsent,
  writePrefs,
  type KV,
} from "./consent.js";

function memory(): KV & { dump(): Record<string, string> } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}
const NOW = new Date("2026-12-13T10:00:00Z");

describe("consent record", () => {
  it("starts undecided and nothing is stored", () => {
    const kv = memory();
    expect(readConsent(kv)).toBeNull();
    expect(kv.dump()).toEqual({});
  });

  it("stores each of the three choices and reads them back", () => {
    for (const d of ["all", "necessary", "none"] as const) {
      const kv = memory();
      const saved = saveConsent(kv, d, NOW);
      expect(saved).toEqual({ v: 1, policy: POLICY_VERSION, decision: d, decidedAt: NOW.toISOString() });
      expect(readConsent(kv)).toEqual(saved);
    }
  });

  it("asks again when the notice has changed, or the record is damaged", () => {
    const kv = memory();
    kv.setItem(CONSENT_KEY, JSON.stringify({ v: 1, policy: "2020-01-01", decision: "all", decidedAt: NOW.toISOString() }));
    expect(readConsent(kv)).toBeNull();
    for (const bad of ["{", "null", "[]", JSON.stringify({ v: 2, policy: POLICY_VERSION, decision: "all", decidedAt: "x" }), JSON.stringify({ v: 1, policy: POLICY_VERSION, decision: "maybe", decidedAt: "x" }), JSON.stringify({ v: 1, policy: POLICY_VERSION, decision: "all" })]) {
      kv.setItem(CONSENT_KEY, bad);
      expect(readConsent(kv)).toBeNull();
    }
  });

  it("what each choice allows", () => {
    const at = (d: "all" | "necessary" | "none") => saveConsent(memory(), d, NOW);
    expect([allowsNecessary(at("all")), allowsPreferences(at("all"))]).toEqual([true, true]);
    expect([allowsNecessary(at("necessary")), allowsPreferences(at("necessary"))]).toEqual([true, false]);
    expect([allowsNecessary(at("none")), allowsPreferences(at("none"))]).toEqual([false, false]);
    expect([allowsNecessary(null), allowsPreferences(null)]).toEqual([false, false]);
  });
});

describe("blocking actions that need the necessary cookie", () => {
  it("allows them after 'all' or 'necessary'", () => {
    expect(() => requireNecessary(saveConsent(memory(), "all", NOW))).not.toThrow();
    expect(() => requireNecessary(saveConsent(memory(), "necessary", NOW))).not.toThrow();
  });

  it("blocks them after 'none', with a message that points to cookie settings", () => {
    try {
      requireNecessary(saveConsent(memory(), "none", NOW));
      throw new Error("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(CookiesRequiredError);
      expect((e as CookiesRequiredError).reason).toBe("rejected");
      expect((e as Error).message).toContain(COOKIE_SETTINGS_MARKER);
      expect((e as Error).message).toMatch(/Reading is still available/);
    }
  });

  it("blocks them before any choice is made, and says to choose first", () => {
    try {
      requireNecessary(null);
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as CookiesRequiredError).reason).toBe("undecided");
      expect((e as Error).message).toMatch(/Choose your cookie settings first/);
    }
  });
});

describe("preferences", () => {
  it("are stored only when the user accepted all", () => {
    const all = memory();
    const cAll = saveConsent(all, "all", NOW);
    expect(writePrefs(all, cAll, { rubricId: "r1" })).toBe(true);
    expect(readPrefs(all, cAll)).toEqual({ rubricId: "r1" });

    for (const d of ["necessary", "none"] as const) {
      const kv = memory();
      const c = saveConsent(kv, d, NOW);
      expect(writePrefs(kv, c, { rubricId: "r1" })).toBe(false);
      expect(kv.getItem(PREFS_KEY)).toBeNull();
      expect(readPrefs(kv, c)).toEqual({});
    }
    expect(writePrefs(memory(), null, { rubricId: "r1" })).toBe(false);
  });

  it("are removed immediately when consent is withdrawn", () => {
    const kv = memory();
    const all = saveConsent(kv, "all", NOW);
    writePrefs(kv, all, { rubricId: "r1" });
    expect(kv.getItem(PREFS_KEY)).not.toBeNull();
    saveConsent(kv, "necessary", NOW);
    expect(kv.getItem(PREFS_KEY)).toBeNull();

    const kv2 = memory();
    writePrefs(kv2, saveConsent(kv2, "all", NOW), { rubricId: "r2" });
    saveConsent(kv2, "none", NOW);
    expect(kv2.getItem(PREFS_KEY)).toBeNull();
    expect(Object.keys(kv2.dump())).toEqual([CONSENT_KEY]); // only the record of the choice remains
  });

  it("ignores stored values of the wrong shape", () => {
    const kv = memory();
    const c = saveConsent(kv, "all", NOW);
    kv.setItem(PREFS_KEY, JSON.stringify({ rubricId: 42, evil: "x" }));
    expect(readPrefs(kv, c)).toEqual({});
    kv.setItem(PREFS_KEY, "{");
    expect(readPrefs(kv, c)).toEqual({});
  });

  it("clearConsent removes the record and the preferences", () => {
    const kv = memory();
    writePrefs(kv, saveConsent(kv, "all", NOW), { rubricId: "r1" });
    clearConsent(kv);
    expect(kv.dump()).toEqual({});
  });
});

describe("the list of stored items stays honest", () => {
  it("every stored item has a purpose and a duration, and there is exactly one optional category", () => {
    for (const i of STORED_ITEMS) {
      expect(i.purpose.length).toBeGreaterThan(20);
      expect(i.duration.length).toBeGreaterThan(5);
    }
    expect(new Set(STORED_ITEMS.map((i) => i.category))).toEqual(new Set(["Necessary", "Preferences"]));
    expect(STORED_ITEMS.map((i) => i.name)).toEqual(["reamplify_csrf", WORKSPACE_KEY, CONSENT_KEY, PREFS_KEY]);
  });
});

describe("workspace code", () => {
  const rnd = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256);
  const consent = (decision: "all" | "necessary" | "none") => ({ v: 1 as const, policy: POLICY_VERSION, decision, decidedAt: "2026-12-14T00:00:00.000Z" });
  it("creates a well-formed code once, and keeps it", () => {
    const kv = memory();
    const a = ensureWorkspace(kv, consent("necessary"), rnd);
    expect(a).toMatch(/^ws_[A-Za-z0-9]{32}$/);
    expect(ensureWorkspace(kv, consent("all"), () => new Uint8Array(32))).toBe(a);
    expect(kv.getItem(WORKSPACE_KEY)).toBe(a);
  });
  it("creates nothing when storage was rejected or no choice was made", () => {
    const kv = memory();
    expect(ensureWorkspace(kv, consent("none"), rnd)).toBeNull();
    expect(ensureWorkspace(kv, null, rnd)).toBeNull();
    expect(kv.getItem(WORKSPACE_KEY)).toBeNull();
  });
  it("replaces a stored value that is not a valid code", () => {
    const kv = memory();
    kv.setItem(WORKSPACE_KEY, "../../etc");
    expect(ensureWorkspace(kv, consent("necessary"), rnd)).toMatch(/^ws_/);
  });
});
