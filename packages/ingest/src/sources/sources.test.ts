import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_EXCERPT, SourceError, firstWebLink, toBuilderSubmission, fetchCrossref, fetchGitHubIssues, fetchHackerNews, fetchStackExchange, htmlToText, publicationKeywords } from "../index.js";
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
describe("Crossref adapter", () => {
  // crossref-works.json: a real /works response captured on 2026-12-26 for "freelancers late invoices cash flow", abstracts cut to 400 characters.
  const STATEMENT = "Freelancers spend hours every month chasing late invoices by email and it hurts their cash flow.";
  it("sends only content words of the statement, never links, e-mail addresses or numbers", () => {
    const k = publicationKeywords("Freelancers lose 15 hours at https://x.example/a and mail me@x.example about late invoices");
    expect(k).toBe("freelancers lose hours mail about late invoices");
    expect(publicationKeywords(STATEMENT)).toBe("freelancers spend hours month chasing late invoices email hurts cash flow");
  });
  it("keeps matches as leads with provenance, never as evidence", async () => {
    const r = await fetchCrossref({ query: "freelancers late invoices cash flow", fetchImpl: respond(fx("crossref-works.json")), now: NOW });
    expect(r.examined).toBe(25);
    expect(r.leads.length).toBeGreaterThan(0);
    expect(r.leads.length).toBeLessThanOrEqual(5);
    for (const l of r.leads) {
      expect(l.countsAsEvidence).toBe(false);
      expect(l.url).toMatch(/^https:\/\/doi\.org\/10\./);
      expect(l.matchedTerms.length).toBeGreaterThan(0);
    }
    expect(r.provenance).toMatchObject({ sourceName: "Crossref REST API", accessMethod: "public-api", retrievedAt: NOW.toISOString() });
    expect(r.provenance.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(r.provenance.requestUrl).toContain("query.bibliographic=freelancers+late+invoices+cash+flow");
  });
  it("drops loose matches: titles that share only 'cash flow' with a ten-word statement are not leads", async () => {
    const r = await fetchCrossref({ query: publicationKeywords(STATEMENT), fetchImpl: respond(fx("crossref-works.json")), now: NOW });
    expect(r.leads.some((l) => /^(Der|Das|Die|Was) /.test(l.title) || l.title === "Discounted Cash Flow")).toBe(false);
  });
  it("adds the mailto contact for Crossref's polite pool when one is configured", async () => {
    let seen = "";
    let ua = "";
    const f = (async (u: string, init?: RequestInit) => { seen = u; ua = String((init?.headers as Record<string, string>)["user-agent"]); return new Response(fx("crossref-works.json")); }) as typeof fetch;
    await fetchCrossref({ query: "late invoices", fetchImpl: f, mailto: "team@example.org" });
    expect(seen).toContain("mailto=team%40example.org");
    expect(ua).toContain("mailto:team@example.org");
  });
  it("reports a rate limit or an unexpected answer as a source error", async () => {
    await expect(fetchCrossref({ query: "x", fetchImpl: respond("{}", { status: 429, headers: { "retry-after": "20" } }) })).rejects.toMatchObject({ retryAfterSeconds: 20 });
    await expect(fetchCrossref({ query: "x", fetchImpl: respond('{"status":"failed"}') })).rejects.toBeInstanceOf(SourceError);
    await expect(fetchCrossref({ query: "  " })).rejects.toBeInstanceOf(SourceError);
  });
});
describe("firstWebLink", () => {
  it("returns only the first link of a joined field", () => {
    expect(firstWebLink("https://main.d28uvwb1b1tuqr.amplifyapp.com/ , https://youtu.be/abc")).toBe("https://main.d28uvwb1b1tuqr.amplifyapp.com/");
    expect(firstWebLink("https://a.example/x,https://b.example")).toBe("https://a.example/x");
    expect(firstWebLink("https://a.example/x https://b.example")).toBe("https://a.example/x");
    expect(firstWebLink("https://a.example/x\nhttps://b.example")).toBe("https://a.example/x");
    expect(firstWebLink("https://a.example/x;https://b.example")).toBe("https://a.example/x");
    expect(firstWebLink("https://a.example/x | https://b.example")).toBe("https://a.example/x");
  });
  it("skips non-address words, strips trailing punctuation, and returns null with no link", () => {
    expect(firstWebLink("demo: https://a.example/x).")).toBe("https://a.example/x");
    expect(firstWebLink("(https://a.example/x)")).toBeNull();
    expect(firstWebLink("coming soon")).toBeNull();
    expect(firstWebLink("ftp://a.example")).toBeNull();
    expect(firstWebLink("")).toBeNull();
    expect(firstWebLink(null)).toBeNull();
  });
  it("is what toBuilderSubmission stores as liveUrl", () => {
    const s = toBuilderSubmission({ submissionId: "/content/abcdef123", title: "T", liveDemoLink: "https://main.d1.amplifyapp.com/ , https://youtu.be/xyz" });
    expect(s?.liveUrl).toBe("https://main.d1.amplifyapp.com/");
    expect(toBuilderSubmission({ submissionId: "/content/abcdef123", title: "T", liveDemoLink: "soon" })?.liveUrl).toBeNull();
  });
});