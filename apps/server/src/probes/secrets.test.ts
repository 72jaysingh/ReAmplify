import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { filterYouTubeCookies } from "@reamplify/probes/cookies";
import { MemorySecretRows, SecretStore } from "./secrets.js";
import { registerAdminRoutes } from "./adminRoutes.js";
// Synthetic cookie lines written for this test; the values are placeholders, not real sessions.
const line = (domain: string, name: string, value: string, exp = 1830000000, http = false) => `${http ? "#HttpOnly_" : ""}${domain}\tTRUE\t/\tTRUE\t${exp}\t${name}\t${value}`;
const EXPORT = ["# Netscape HTTP Cookie File", line(".youtube.com", "SID", "yt-sid-placeholder"), line(".youtube.com", "LOGIN_INFO", "yt-login-placeholder", 1840000000, true), line(".google.com", "SID", "google-sid-placeholder"), line("us-east-1.signin.aws", "aws-creds", "aws-placeholder"), "broken line"].join("\n");
const KEY = "a".repeat(64), OP = "o".repeat(32), WK = "w".repeat(32);

describe("YouTube cookie filter", () => {
  it("keeps only youtube.com cookies and reports names and dates, never values", () => {
    const f = filterYouTubeCookies(EXPORT, new Date("2027-01-01T00:00:00Z"));
    expect(f.summary).toMatchObject({ kept: 2, dropped: 2, malformed: 1, loginCookies: ["SID", "LOGIN_INFO"], expiredNow: 0 });
    expect(f.summary.droppedDomains).toEqual([".google.com", "us-east-1.signin.aws"]);
    expect(f.text).toContain("yt-sid-placeholder");
    expect(f.text).toContain("#HttpOnly_.youtube.com");
    expect(f.text).not.toMatch(/google-sid|aws-placeholder/);
    expect(JSON.stringify(f.summary)).not.toMatch(/placeholder/);
  });
});

describe("secret store", () => {
  it("stores ciphertext only, versions every save, and restores after a delete", async () => {
    const rows = new MemorySecretRows();
    const s = new SecretStore(rows, KEY);
    await s.save("x", "first", { n: 1 });
    await s.save("x", "second", { n: 2 });
    expect(JSON.stringify(await rows.list("x"))).not.toMatch(/first|second/);
    expect((await s.current("x"))!.text).toBe("second");
    expect(await s.remove("x")).toBe(2);
    expect((await s.current("x"))!.text).toBe("first");
    const r = await s.restore("x", 2);
    expect(r!.version).toBe(3);
    expect((await s.current("x"))!.text).toBe("second");
    expect((await s.versions("x")).map((v) => [v.version, Boolean(v.deletedAt)])).toEqual([[3, false], [2, true], [1, false]]);
  });
  it("cannot be read with another key, and refuses a short key", async () => {
    const rows = new MemorySecretRows();
    await new SecretStore(rows, KEY).save("x", "secret", {});
    await expect(new SecretStore(rows, "b".repeat(64)).current("x")).rejects.toThrow();
    expect(() => new SecretStore(rows, "abc")).toThrow(/64 hex/);
  });
});

describe("operator and worker routes", () => {
  const setup = () => {
    const app = new Hono();
    registerAdminRoutes(app, { secrets: new SecretStore(new MemorySecretRows(), KEY), operatorToken: OP, workerToken: WK });
    const req = (method: string, path: string, headers: Record<string, string>, body?: unknown) => app.request(`http://x${path}`, { method, headers: { "content-type": "application/json", ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return req;
  };
  it("needs the operator token, filters on save, and never returns values except in the backup", async () => {
    const req = setup();
    expect((await req("PUT", "/api/admin/youtube-cookies", { "x-operator-token": WK }, { text: EXPORT })).status).toBe(403);
    const saved = await req("PUT", "/api/admin/youtube-cookies", { "x-operator-token": OP }, { text: EXPORT, note: "test" });
    expect(saved.status).toBe(201);
    const st = await (await req("GET", "/api/admin/youtube-cookies", { "x-operator-token": OP })).text();
    expect(st).toContain('"kept":2');
    expect(st).not.toMatch(/placeholder/);
    const backup = await (await req("GET", "/api/admin/youtube-cookies/backup", { "x-operator-token": OP })).text();
    expect(backup).toContain("yt-sid-placeholder");
    expect(backup).not.toContain("google-sid-placeholder");
  });
  it("refuses a file with no YouTube cookies or no sign-in", async () => {
    const req = setup();
    expect((await req("PUT", "/api/admin/youtube-cookies", { "x-operator-token": OP }, { text: line(".google.com", "SID", "g") })).status).toBe(422);
    const r = await req("PUT", "/api/admin/youtube-cookies", { "x-operator-token": OP }, { text: line(".youtube.com", "PREF", "f6=1") });
    expect(r.status).toBe(422);
    expect(((await r.json()) as { code: string }).code).toBe("not_signed_in");
  });
  it("gives the worker the current file with the worker token only", async () => {
    const req = setup();
    expect((await req("GET", "/api/probes/secrets/youtube-cookies", { "x-probes-token": WK })).status).toBe(404);
    await req("PUT", "/api/admin/youtube-cookies", { "x-operator-token": OP }, { text: EXPORT });
    expect((await req("GET", "/api/probes/secrets/youtube-cookies", { "x-probes-token": OP })).status).toBe(403);
    const w = (await (await req("GET", "/api/probes/secrets/youtube-cookies", { "x-probes-token": WK })).json()) as { text: string; version: number };
    expect(w.version).toBe(1);
    expect(w.text).toContain("LOGIN_INFO");
  });
});
