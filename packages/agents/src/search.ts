import { z } from "zod";
import type { SearchResult, WebSearchPort } from "./sources.js";

export class SearchError extends Error {}

const ResponseSchema = z.object({
  results: z
    .array(z.object({ title: z.string().default(""), url: z.string().url(), content: z.string().default("") }))
    .default([]),
});

export interface TavilyOptions {
  /** Tavily API key (starts with "tvly-"). When absent the documented keyless mode is used, which is rate-limited. */
  apiKey?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Web search through Tavily's search API.
 * The key is only ever sent in the Authorization header. It is never included in an error message or log line.
 * The query leaves this machine, so callers should make search an explicit choice.
 */
export class TavilySearch implements WebSearchPort {
  readonly mode: "keyed" | "keyless";

  constructor(private readonly o: TavilyOptions = {}) {
    this.mode = o.apiKey ? "keyed" : "keyless";
  }

  async search(query: string, limit = 5): Promise<SearchResult[]> {
    const q = query.replace(/\s+/g, " ").trim().slice(0, 380);
    if (!q) return [];
    const f = this.o.fetchImpl ?? fetch;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), this.o.timeoutMs ?? 20_000);
    let res: Response;
    try {
      res = await f(`${(this.o.baseUrl ?? "https://api.tavily.com").replace(/\/$/, "")}/search`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.o.apiKey ? { authorization: `Bearer ${this.o.apiKey}` } : { "x-tavily-access-mode": "keyless" }),
        },
        body: JSON.stringify({ query: q, max_results: Math.max(1, Math.min(limit, 10)), search_depth: "basic", include_answer: false, include_raw_content: false }),
        signal: ac.signal,
      });
    } catch (e) {
      throw new SearchError(`Web search could not be reached (${e instanceof Error && e.name === "AbortError" ? "timed out" : "network error"}).`);
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401 || res.status === 403) throw new SearchError("Web search rejected the credentials. Check TAVILY_API_KEY.");
    if (res.status === 429 || res.status === 432 || res.status === 433) {
      throw new SearchError(`Web search limit reached (HTTP ${res.status}). ${this.mode === "keyless" ? "Add a free TAVILY_API_KEY to raise the limit." : "Wait for the monthly credits to reset or upgrade the plan."}`);
    }
    if (!res.ok) throw new SearchError(`Web search failed (HTTP ${res.status}).`);
    const parsed = ResponseSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new SearchError("Web search returned a response in an unexpected format.");
    return parsed.data.results.slice(0, limit).map((r) => ({ title: r.title, url: r.url, snippet: r.content.slice(0, 500) }));
  }
}
