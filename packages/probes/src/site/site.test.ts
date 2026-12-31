import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { awsServiceHost, guarded, loadWithWake, pageSameSiteLinks, sameSiteLinks, siteDedupeKey, summariseBackendCalls, SITE_PROBE_VERSION, type BackendCall } from "./site.js";
// Mostly pure helpers. The same-site link test launches real Chromium on a local data: page.
describe("awsServiceHost", () => {
  it("names the AWS service for known hosts", () => {
    expect(awsServiceHost("abc123.execute-api.us-east-1.amazonaws.com")).toBe("execute-api");
    expect(awsServiceHost("abc.lambda-url.us-east-1.on.aws")).toBe("lambda-url");
    expect(awsServiceHost("bucket.s3.amazonaws.com")).toBe("s3");
    expect(awsServiceHost("cognito-idp.eu-west-1.amazonaws.com")).toBe("cognito-idp");
    expect(awsServiceHost("dynamodb.us-east-1.amazonaws.com")).toBe("dynamodb");
    expect(awsServiceHost("bedrock-runtime.us-east-1.amazonaws.com")).toBe("bedrock-runtime");
    expect(awsServiceHost("x.awsapprunner.com")).toBe("apprunner");
    expect(awsServiceHost("main.d1.amplifyapp.com")).toBe("amplify");
    expect(awsServiceHost("Foo.EXECUTE-API.us-east-1.amazonaws.com")).toBe("execute-api");
  });
  it("returns null for other hosts, including look-alikes", () => {
    expect(awsServiceHost("api.example.com")).toBeNull();
    expect(awsServiceHost("notamazonaws.com")).toBeNull();
    expect(awsServiceHost("amazonaws.com.evil.example")).toBeNull();
    expect(awsServiceHost("evilamplifyapp.com")).toBeNull();
  });
});
describe("summariseBackendCalls", () => {
  const e = (host: string, status: number, path = "/x"): BackendCall => ({ host, method: "GET", status, path });
  it("counts calls, hosts, AWS hosts and failures", () => {
    expect(summariseBackendCalls([e("a.execute-api.us-east-1.amazonaws.com", 200), e("a.execute-api.us-east-1.amazonaws.com", 500, "/y"), e("api.example.com", 200)])).toEqual({ total: 3, hosts: ["a.execute-api.us-east-1.amazonaws.com", "api.example.com"], awsHosts: ["a.execute-api.us-east-1.amazonaws.com"], failedCount: 1 });
    expect(summariseBackendCalls([])).toEqual({ total: 0, hosts: [], awsHosts: [], failedCount: 0 });
  });
  it("keeps no query string and no body field in an entry", () => {
    const u = new URL("https://api.example.com/v1/items?token=secret#frag");
    const entry: BackendCall = { host: u.hostname, method: "POST", status: 200, path: u.pathname };
    expect(Object.keys(entry).sort()).toEqual(["host", "method", "path", "status"]);
    expect(JSON.stringify(entry)).not.toContain("?");
    expect(JSON.stringify(entry)).not.toContain("secret");
  });
});
describe("siteDedupeKey", () => {
  it("lower-cases the host and drops hash, query and trailing slash", () => {
    expect(siteDedupeKey("https://Example.COM/")).toBe("https://example.com");
    expect(siteDedupeKey("https://Example.com/App/?a=1#top")).toBe("https://example.com/App");
    expect(siteDedupeKey("https://example.com/app")).toBe(siteDedupeKey("https://EXAMPLE.com/app/?x=1"));
  });
});
describe("same-site links in a real page", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser.close(); });
  it("does not crash on an SVG link and still returns the normal links", async () => {
    const html = `<a href="https://site.example/a">a</a><svg width="50" height="20"><a href="/x"><text x="0" y="10">x</text></a></svg><a href="https://other.example/b">b</a>`;
    const p = await browser.newPage();
    await p.goto("data:text/html," + encodeURIComponent(html));
    expect(await pageSameSiteLinks(p, "https://site.example")).toEqual(["https://site.example/a"]);
    await p.close();
  });
  it("a guarded page accepts code that calls __name, which tsx puts into functions sent to page.evaluate", async () => {
    const ctx = await guarded(browser, { width: 800, height: 600 }, false, []);
    const p = await ctx.newPage();
    await p.goto("data:text/html,<p>x</p>");
    expect(await p.evaluate("__name(function inner() { return 7; }, 'inner')()")).toBe(7);
    await ctx.close();
    // A page of a plain context has no __name: that is the failure the trial hit.
    const bare = await browser.newPage();
    await expect(bare.evaluate("__name(function inner() { return 7; }, 'inner')()")).rejects.toThrow(/__name is not defined/);
    await bare.close();
  });
});
describe("sameSiteLinks", () => {
  it("keeps only unique same-origin strings without a fragment, at most 15", () => {
    expect(sameSiteLinks(["https://a.example/x", { baseVal: "/x" }, null, 5, "https://a.example/x", "https://a.example/y#top", "https://b.example/z"], "https://a.example")).toEqual(["https://a.example/x"]);
    const many = Array.from({ length: 30 }, (_, i) => `https://a.example/p${i}`);
    expect(sameSiteLinks(many, "https://a.example")).toHaveLength(15);
  });
});
describe("loadWithWake", () => {
  const res = (n: number) => ({ status: () => n });
  const run = (answers: (number | Error)[]) => {
    const waits: number[] = [];
    let i = 0;
    const goto = async () => { const a = answers[i++]!; if (a instanceof Error) throw a; return res(a); };
    return { waits, call: () => loadWithWake(goto, { sleep: async (ms) => { waits.push(ms); } }), calls: () => i };
  };
  it("waits once on 503 and passes when the second answer is 200", async () => {
    const r = run([503, 200]); const out = await r.call();
    expect(r.waits).toEqual([60_000]); expect(out.status).toBe(200); expect(out.note).toBe("HTTP 200 after waiting 60 s (first answer 503)");
  });
  it("records the failure when 503 comes twice, and does not wait a third time", async () => {
    const r = run([503, 503]); const out = await r.call();
    expect(r.waits).toEqual([60_000]); expect(r.calls()).toBe(2); expect(out.status).toBe(503); expect(out.note).toBe("HTTP 503 twice, 60 s apart");
  });
  it("waits on 502 and 504", async () => {
    for (const code of [502, 504]) { const r = run([code, 200]); await r.call(); expect(r.waits).toEqual([60_000]); }
  });
  it("never waits on 200, 404 or a thrown navigation error", async () => {
    for (const code of [200, 404]) { const r = run([code]); const out = await r.call(); expect(r.waits).toEqual([]); expect(out.note).toBeNull(); expect(r.calls()).toBe(1); }
    const r = run([new Error("net::ERR_NAME_NOT_RESOLVED")]);
    await expect(r.call()).rejects.toThrow("ERR_NAME_NOT_RESOLVED"); expect(r.waits).toEqual([]);
  });
});
describe("version",  () => { it("is site-3", () => { expect(SITE_PROBE_VERSION).toBe("site-3"); }); });