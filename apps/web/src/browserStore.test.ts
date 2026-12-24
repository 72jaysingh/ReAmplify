import { describe, expect, it } from "vitest";
import { PREFS_KEY, WORKSPACE_KEY, ensureWorkspace, readPrefs, safeStorage, writePrefs, type KV } from "./browserStore";

function memoryKv(initial: Record<string, string> = {}): KV & { dump(): Record<string, string> } {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}
const rnd = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) % 256);

describe("workspace code", () => {
  it("is created on first use in the shape the server accepts, and kept after that", () => {
    const kv = memoryKv();
    const id = ensureWorkspace(kv, rnd);
    expect(id).toMatch(/^ws_[A-Za-z0-9]{22,48}$/);
    expect(ensureWorkspace(kv, () => new Uint8Array(32))).toBe(id);
    expect(kv.getItem(WORKSPACE_KEY)).toBe(id);
  });

  it("replaces a stored value that has the wrong shape", () => {
    const kv = memoryKv({ [WORKSPACE_KEY]: "not-a-workspace" });
    expect(ensureWorkspace(kv, rnd)).toMatch(/^ws_[A-Za-z0-9]{22,48}$/);
  });

  it("needs no consent record, and removes the one an earlier version wrote", () => {
    const kv = memoryKv({ "reamplify.consent": JSON.stringify({ v: 1, decision: "none" }) });
    expect(ensureWorkspace(kv, rnd)).toMatch(/^ws_/);
    expect(kv.getItem("reamplify.consent")).toBeNull();
  });
});

describe("preferences", () => {
  it("round-trips the last rubric with no consent step", () => {
    const kv = memoryKv();
    writePrefs(kv, { rubricId: "zecode-problem-discovery" });
    expect(readPrefs(kv)).toEqual({ rubricId: "zecode-problem-discovery" });
  });

  it("ignores stored junk", () => {
    expect(readPrefs(memoryKv({ [PREFS_KEY]: "{not json" }))).toEqual({});
    expect(readPrefs(memoryKv({ [PREFS_KEY]: JSON.stringify({ rubricId: 5, other: "x" }) }))).toEqual({});
  });
});

describe("safeStorage", () => {
  it("falls back to memory when local storage is unavailable", () => {
    const kv = safeStorage();
    kv.setItem("a", "b");
    expect(kv.getItem("a")).toBe("b");
    kv.removeItem("a");
    expect(kv.getItem("a")).toBeNull();
  });
});
