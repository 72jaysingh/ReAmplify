import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_EXCERPT, SourceError, fetchGitHubIssues, fetchHackerNews, fetchStackExchange, htmlToText } from "../index.js";
// The fixtures are real responses captured from each API on 2026-12-13, with author objects removed and bodies cut to 400 characters.
const fx = (n: string) => readFileSync(new URL(`../../test-fixtures/${n}`, import.meta.url), "utf8");
const respond = (body: string, init: ResponseInit = {}) => (async () => new Response(body, { status: 200, headers: { "content-type": "application/json" }, ...init })) as typeof fetch;
const NOW = new Date("2026-12-14T00:00:00Z");
describe("Hacker News adapter", () => {
  it("turns real search hits into items with a link, a short excerpt and the terms", async () => {
    const { items } = await fetchHackerNews({ query: "I wish there was", fetchImpl: respond(fx("hackernews-search.json")), now: NOW });
    expect(items.length).toBeGreaterThan(0);
    const first = items[0]!;
    expect(first.url).toMatch(/^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/);
    expect(first.source).toBe("hackernews");
    expect(first.retrievedAt).toBe(NOW.toISOString());
    expect(first.termsNote.length).toBeGreaterThan(20);
    expect(first.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(items.every((i) => i.excerpt.length <= MAX_EXCERPT && i.excerpt.length > 0)).toBe(true);
  });
  it("decodes the HTML in story text and keeps no author or story tags", async () => {
    const { items } = await fetchHackerNews({ query: "x", fetchImpl: respond(fx("hackernews-search.json")), now: NOW });
    expect(items.some((i) => /&#x27;|&amp;|<p>/.test(i.excerpt))).toBe(false);
    expect(items.flatMap((i) => i.tags).some((t) => t.startsWith("author_") || t.startsWith("story_"))).toBe(false);
    expect(JSON.stringify(items)).not.toMatch(/"author"/);
  });
  it("reports a refused call as a source error with a wait time", async () => {
    await expect(fetchHackerNews({ query: "x", fetchImpl: respond("{}", { status: 429, headers: { "retry-after": "30" } }) })).rejects.toMatchObject({ retryAfterSeconds: 30 });
  });
});
describe("Stack Exchange adapter", () => {
  it("reads real items, keeps the licence and drops the owner", async () => {
    const { items } = await fetchStackExchange({ query: "wish there was", site: "softwarerecs", fetchImpl: respond(fx("stackexchange-search.json")), now: NOW });
    expect(items.length).toBeGreaterThan(0);
    const i = items[0]!;
    expect(i.url).toMatch(/^https:\/\/softwarerecs\.stackexchange\.com\/questions\/\d+\//);
    expect(i.termsNote).toMatch(/CC BY-SA 4\.0/);
    expect(i.excerpt).not.toMatch(/<[a-z]/i);
    expect(i.tags[0]).toBe("softwarerecs");
    expect(JSON.stringify(items)).not.toMatch(/display_name|profile_image|"owner"/);
  });
  it("passes the key and reports a backoff", async () => {
    let seen = "";
    const f = (async (u: string) => { seen = u; return new Response(JSON.stringify({ items: [], backoff: 12 })); }) as unknown as typeof fetch;
    const r = await fetchStackExchange({ query: "x", site: "workplace", key: "K123", fetchImpl: f });
    expect(seen).toContain("key=K123");
    expect(seen).toContain("site=workplace");
    expect(r.backoffSeconds).toBe(12);
  });
  it("turns an HTTP error into a source error", async () => {
    await expect(fetchStackExchange({ query: "x", site: "workplace", fetchImpl: respond(JSON.stringify({ error_message: "too many requests" }), { status: 400 }) })).rejects.toBeInstanceOf(SourceError);
  });
});
describe("GitHub adapter", () => {
  it("reads real issues, strips code and markup and drops the user", async () => {
    const { items } = await fetchGitHubIssues({ query: '"I wish" label:enhancement', fetchImpl: respond(fx("github-search-issues.json")), now: NOW });
    expect(items.length).toBeGreaterThan(0);
    const i = items[0]!;
    expect(i.url).toMatch(/^https:\/\/github\.com\/.+\/issues\/\d+$/);
    expect(i.excerpt).not.toMatch(/```|<[a-z]/i);
    expect(JSON.stringify(items)).not.toMatch(/"login"|avatar|"user"/);
    expect(i.tags.length).toBeGreaterThan(0);
  });
  it("sends the token when there is one and the query filters", async () => {
    let headers: Record<string, string> = {}; let url = "";
    const f = (async (u: string, init: RequestInit) => { url = u; headers = init.headers as Record<string, string>; return new Response(JSON.stringify({ items: [] })); }) as unknown as typeof fetch;
    await fetchGitHubIssues({ query: "invoices", token: "T0K", fetchImpl: f });
    expect(headers.authorization).toBe("Bearer T0K");
    expect(new URL(url).searchParams.get("q")).toContain("is:issue is:public");
  });
  it("reports a rate limit with the time to wait", async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 45);
    await expect(fetchGitHubIssues({ query: "x", fetchImpl: respond("{}", { status: 403, headers: { "x-ratelimit-reset": reset } }) })).rejects.toMatchObject({ retryAfterSeconds: expect.any(Number) });
  });
});
describe("htmlToText", () => {
  it("removes tags, decodes entities and collapses space", () => {
    expect(htmlToText("<p>It&#x27;s  <b>fine</b></p>\n<p>ok &amp; done</p>")).toBe("It's fine ok & done");
  });
});