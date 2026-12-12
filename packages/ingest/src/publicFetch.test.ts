import { describe, expect, it } from "vitest";
import { FetchRefusedError, UnsafeUrlError, assertPublicUrl, fetchPublicPage, isPrivateAddress, robotsAllows, type FetchFn } from "./index.js";

const PUBLIC = async () => ["93.184.216.34"];

describe("SSRF guard", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])(
    "treats %s as private",
    (ip) => expect(isPrivateAddress(ip)).toBe(true),
  );
  it.each(["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:4700:4700::1111"])("treats %s as public", (ip) => expect(isPrivateAddress(ip)).toBe(false));

  it("refuses non-http schemes, credentials, localhost and private literals", async () => {
    for (const u of ["file:///etc/passwd", "ftp://example.test/", "http://user:pw@example.test/", "http://localhost:3000/", "http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest/meta-data/", "not a url"]) {
      await expect(assertPublicUrl(u, PUBLIC)).rejects.toThrow(UnsafeUrlError);
    }
  });
  it("refuses a public-looking name that resolves to a private address (DNS rebinding)", async () => {
    await expect(assertPublicUrl("https://evil.example.test/", async () => ["10.0.0.5"])).rejects.toThrow(/non-public/);
    await expect(assertPublicUrl("https://mixed.example.test/", async () => ["93.184.216.34", "127.0.0.1"])).rejects.toThrow(/non-public/);
  });
  it("accepts a public host", async () => {
    expect((await assertPublicUrl("https://example.test/a", PUBLIC)).host).toBe("example.test");
  });
});

describe("robots.txt", () => {
  const txt = "User-agent: *\nDisallow: /private\nAllow: /private/open\n\nUser-agent: ReAmplifyResearchBot\nDisallow: /blocked\n";
  it("uses the most specific matching rule", () => {
    expect(robotsAllows(txt, "/private/x", "otherbot")).toBe(false);
    expect(robotsAllows(txt, "/private/open/a", "otherbot")).toBe(true);
    expect(robotsAllows(txt, "/fine", "otherbot")).toBe(true);
  });
  it("prefers the group that names our agent", () => {
    expect(robotsAllows(txt, "/blocked/a", "ReAmplifyResearchBot/0.1")).toBe(false);
    expect(robotsAllows(txt, "/private/x", "ReAmplifyResearchBot/0.1")).toBe(true);
  });
  it("an empty robots.txt allows everything", () => expect(robotsAllows("", "/x", "bot")).toBe(true));
});

function fakeFetch(routes: Record<string, () => Response>): FetchFn {
  return async (u) => {
    const r = routes[u];
    if (!r) return new Response("not found", { status: 404 });
    return r();
  };
}
const html = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
const opts = (f: FetchFn) => ({ fetchImpl: f, lookup: PUBLIC, minIntervalMs: 0 });

describe("fetchPublicPage", () => {
  it("returns a record with public-fetch provenance and strips scripts", async () => {
    const f = fakeFetch({
      "https://ok.test/robots.txt": () => new Response("User-agent: *\nDisallow: /nope\n", { status: 200 }),
      "https://ok.test/page": () => html("<html><head><title>T</title></head><body><script>x()</script><p>Real text</p></body></html>"),
    });
    const r = await fetchPublicPage("https://ok.test/page", opts(f));
    expect(r.accessMethod).toBe("public-fetch");
    expect(r.fields.title).toBe("T");
    expect(r.fields.text).toContain("Real text");
    expect(r.fields.text).not.toContain("x()");
    expect(r.contentHash).toMatch(/^[a-f0-9]{64}$/);
  });
  it("obeys robots.txt", async () => {
    const f = fakeFetch({
      "https://ok.test/robots.txt": () => new Response("User-agent: *\nDisallow: /nope\n", { status: 200 }),
      "https://ok.test/nope": () => html("<p>secret</p>"),
    });
    await expect(fetchPublicPage("https://ok.test/nope", opts(f))).rejects.toThrow(/disallows/);
  });
  it("does not fetch when robots.txt errors", async () => {
    const f = fakeFetch({ "https://ok.test/robots.txt": () => new Response("", { status: 503 }) });
    await expect(fetchPublicPage("https://ok.test/page", opts(f))).rejects.toThrow(FetchRefusedError);
  });
  it("re-checks every redirect hop and refuses a redirect to a private address", async () => {
    const f = fakeFetch({
      "https://ok.test/robots.txt": () => new Response("", { status: 404 }),
      "https://ok.test/go": () => new Response("", { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } }),
    });
    await expect(fetchPublicPage("https://ok.test/go", opts(f))).rejects.toThrow(UnsafeUrlError);
  });
  it("refuses non-text content and oversize bodies", async () => {
    const f = fakeFetch({
      "https://ok.test/robots.txt": () => new Response("", { status: 404 }),
      "https://ok.test/bin": () => new Response("x", { status: 200, headers: { "content-type": "application/pdf" } }),
      "https://ok.test/big": () => new Response("y".repeat(5000), { status: 200, headers: { "content-type": "text/plain" } }),
    });
    await expect(fetchPublicPage("https://ok.test/bin", opts(f))).rejects.toThrow(/Unsupported content type/);
    await expect(fetchPublicPage("https://ok.test/big", { ...opts(f), maxBytes: 1000 })).rejects.toThrow(/limit/);
  });
});
