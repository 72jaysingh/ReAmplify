import { describe, expect, it } from "vitest";
import { SearchError, TavilySearch } from "./index.js";

// A stub stands in for the network. The live check is scripts/live-search.ts.
const SECRET = "tvly-SECRET-KEY-DO-NOT-LEAK-0123456789abcdef0123456789abcdef";

function stub(status: number, body: unknown, seen: { url?: string; init?: RequestInit }[] = []): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    seen.push({ url, ...(init ? { init } : {}) });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

const OK = { results: [{ title: "A", url: "https://a.example/x", content: "alpha ".repeat(200) }, { title: "B", url: "https://b.example/y", content: "beta" }, { title: "C", url: "https://c.example/z", content: "gamma" }] };

describe("TavilySearch", () => {
  it("sends the key as a bearer token and maps results with a trimmed snippet", async () => {
    const seen: { url?: string; init?: RequestInit }[] = [];
    const s = new TavilySearch({ apiKey: SECRET, fetchImpl: stub(200, OK, seen) });
    const r = await s.search("late invoices freelancers", 2);
    expect(s.mode).toBe("keyed");
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ title: "A", url: "https://a.example/x" });
    expect(r[0]?.snippet.length).toBeLessThanOrEqual(500);
    const h = seen[0]?.init?.headers as Record<string, string>;
    expect(h.authorization).toBe(`Bearer ${SECRET}`);
    expect(h["x-tavily-access-mode"]).toBeUndefined();
    expect(seen[0]?.url).toBe("https://api.tavily.com/search");
    expect(JSON.parse(seen[0]?.init?.body as string)).toMatchObject({ max_results: 2, search_depth: "basic", include_answer: false });
  });

  it("uses the documented keyless header when there is no key", async () => {
    const seen: { url?: string; init?: RequestInit }[] = [];
    const s = new TavilySearch({ fetchImpl: stub(200, OK, seen) });
    await s.search("q");
    expect(s.mode).toBe("keyless");
    const h = seen[0]?.init?.headers as Record<string, string>;
    expect(h["x-tavily-access-mode"]).toBe("keyless");
    expect(h.authorization).toBeUndefined();
  });

  it("truncates a long query and returns nothing for an empty one without calling the network", async () => {
    const seen: { url?: string; init?: RequestInit }[] = [];
    const s = new TavilySearch({ apiKey: SECRET, fetchImpl: stub(200, OK, seen) });
    expect(await s.search("   ")).toEqual([]);
    expect(seen).toHaveLength(0);
    await s.search("x".repeat(2000));
    expect(JSON.parse(seen[0]?.init?.body as string).query.length).toBeLessThanOrEqual(380);
  });

  it("explains rate limits and rejected credentials, and never puts the key in an error", async () => {
    const limited = new TavilySearch({ apiKey: SECRET, fetchImpl: stub(429, {}) });
    await expect(limited.search("q")).rejects.toThrow(/limit reached/);
    const keyless = new TavilySearch({ fetchImpl: stub(429, {}) });
    await expect(keyless.search("q")).rejects.toThrow(/TAVILY_API_KEY/);
    const bad = new TavilySearch({ apiKey: SECRET, fetchImpl: stub(401, {}) });
    const errs: string[] = [];
    for (const s of [limited, bad, new TavilySearch({ apiKey: SECRET, fetchImpl: stub(500, {}) }), new TavilySearch({ apiKey: SECRET, fetchImpl: stub(200, { results: "nope" }) })]) {
      try {
        await s.search("q");
      } catch (e) {
        expect(e).toBeInstanceOf(SearchError);
        errs.push(String((e as Error).message));
      }
    }
    expect(errs).toHaveLength(4);
    expect(errs.join(" ")).not.toContain(SECRET);
    expect(errs.join(" ")).not.toContain("tvly-");
  });

  it("reports a network failure without leaking details", async () => {
    const s = new TavilySearch({ apiKey: SECRET, fetchImpl: (async () => { throw new Error(`connect ECONNREFUSED with Authorization Bearer ${SECRET}`); }) as unknown as typeof fetch });
    await expect(s.search("q")).rejects.toThrow(/could not be reached/);
    await s.search("q").catch((e: Error) => expect(e.message).not.toContain(SECRET));
  });
});
