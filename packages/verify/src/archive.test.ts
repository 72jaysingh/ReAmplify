import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { RepoAccessError, fetchGithubArchive } from "./archive.js";
const zipResponse = (entries: Record<string, string | Uint8Array>, init: ResponseInit = {}) => {
  const data = zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])));
  return (async () => new Response(data, { status: 200, headers: { "content-type": "application/zip" }, ...init })) as typeof fetch;
};
const URL_OK = "https://github.com/acme/widget";
describe("fetchGithubArchive", () => {
  it("unpacks plain files without the top folder and reports what it kept", async () => {
    const h = await fetchGithubArchive(URL_OK, { fetchImpl: zipResponse({ "acme-widget-abc/README.md": "# Widget", "acme-widget-abc/src/index.ts": "export const a = 1;" }) });
    try {
      expect(await readFile(join(h.dir, "README.md"), "utf8")).toBe("# Widget");
      expect(await readFile(join(h.dir, "src", "index.ts"), "utf8")).toContain("export const a");
      expect(h.info).toMatchObject({ method: "github-archive", filesKept: 2 });
    } finally {
      await h.cleanup();
    }
    expect(existsSync(h.dir)).toBe(false);
  });
  it("never writes outside its folder, whatever the paths say", async () => {
    const h = await fetchGithubArchive(URL_OK, { fetchImpl: zipResponse({ "r/ok.txt": "ok", "r/../../evil.txt": "x", "r/a/../../evil2.txt": "x", "r/sub\\evil3.txt": "x" }) });
    try {
      expect(h.info.filesSkipped.unsafePath).toBeGreaterThanOrEqual(3);
      expect(existsSync(join(h.dir, "ok.txt"))).toBe(true);
      expect(existsSync(join(h.dir, "..", "evil.txt"))).toBe(false);
      expect(existsSync(join(h.dir, "..", "..", "evil2.txt"))).toBe(false);
    } finally {
      await h.cleanup();
    }
  });
  it("skips dependency folders and files over the size limit, and counts them", async () => {
    const h = await fetchGithubArchive(URL_OK, { limits: { maxFileBytes: 100 }, fetchImpl: zipResponse({ "r/node_modules/x/index.js": "x", "r/.git/config": "x", "r/big.bin": "y".repeat(500), "r/small.txt": "ok" }) });
    try {
      expect(h.info.filesSkipped).toEqual({ tooLarge: 1, unsafePath: 0, ignoredFolder: 2 });
      expect(h.info.filesKept).toBe(1);
    } finally {
      await h.cleanup();
    }
  });
  it("refuses an archive with too many files or too much content", async () => {
    await expect(fetchGithubArchive(URL_OK, { limits: { maxFiles: 2 }, fetchImpl: zipResponse({ "r/a": "1", "r/b": "2", "r/c": "3" }) })).rejects.toMatchObject({ status: "too_large" });
    await expect(fetchGithubArchive(URL_OK, { limits: { maxTotalBytes: 50 }, fetchImpl: zipResponse({ "r/a": "x".repeat(40), "r/b": "x".repeat(40) }) })).rejects.toMatchObject({ status: "too_large" });
    await expect(fetchGithubArchive(URL_OK, { limits: { maxDownloadBytes: 10 }, fetchImpl: zipResponse({ "r/a": "x".repeat(400) }) })).rejects.toMatchObject({ status: "too_large" });
  });
  it("tells a missing or private repository apart from an unreachable GitHub", async () => {
    const status = (code: number) => (async () => new Response("Not Found", { status: code })) as typeof fetch;
    await expect(fetchGithubArchive(URL_OK, { fetchImpl: status(404) })).rejects.toMatchObject({ status: "not_found_or_private" });
    await expect(fetchGithubArchive(URL_OK, { fetchImpl: status(429) })).rejects.toMatchObject({ status: "unreachable" });
    await expect(fetchGithubArchive(URL_OK, { fetchImpl: status(502) })).rejects.toMatchObject({ status: "unreachable" });
    await expect(fetchGithubArchive(URL_OK, { fetchImpl: (async () => { throw new TypeError("fetch failed"); }) as typeof fetch })).rejects.toMatchObject({ status: "unreachable" });
  });
  it("reports a timeout as unreachable", async () => {
    const slow = ((_u: string, init: RequestInit) => new Promise((_res, rej) => { init.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "TimeoutError" }))); })) as unknown as typeof fetch;
    await expect(fetchGithubArchive(URL_OK, { fetchImpl: slow, limits: { timeoutMs: 30 } })).rejects.toMatchObject({ status: "unreachable", message: expect.stringMatching(/did not answer/) });
  });
  it("refuses addresses that are not public GitHub repositories before any request", async () => {
    let called = false;
    const f = (async () => { called = true; return new Response("x"); }) as typeof fetch;
    for (const u of ["https://gitlab.com/a/b", "http://github.com/a/b", "file:///etc/passwd", "https://github.com/a", "https://github.com/../b"]) {
      await expect(fetchGithubArchive(u, { fetchImpl: f })).rejects.toBeInstanceOf(RepoAccessError);
    }
    expect(called).toBe(false);
  });
  it("rejects a corrupt archive without crashing", async () => {
    await expect(fetchGithubArchive(URL_OK, { fetchImpl: (async () => new Response(new Uint8Array([1, 2, 3, 4]))) as typeof fetch })).rejects.toMatchObject({ status: "unreachable" });
  });
});