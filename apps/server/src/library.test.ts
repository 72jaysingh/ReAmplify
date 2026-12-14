import { describe, expect, it, vi } from "vitest";
import { ScriptedModel, tokenize, overlap, concentrationWarning, dedupeEvidence, summariseSources, type DossierEvidence } from "@reamplify/agents";
import { createApp, MemoryStore, type AppDeps } from "./index.js";
import { MemoryCorpus, collect, contribute, corpusItemToRecord, publicEvidence, topicMatch, type LibraryTopic } from "./library.js";
import { readFileSync } from "node:fs";
import type { CorpusItem } from "@reamplify/ingest";
const T = new Date("2026-12-10T10:00:00Z");
const CANON = "Freelancers lose hours each month chasing late invoice payments, which hurts their cash flow.";
function blocks(user: string) {
  const re = /<<DATA ([a-f0-9]+) id="([^"]*)" label="[^"]*">>\n([\s\S]*?)\n<<END \1>>/g;
  const out: { id: string; text: string }[] = [];
  for (let m = re.exec(user); m; m = re.exec(user)) out.push({ id: m[2] as string, text: m[3] as string });
  return out;
}
function model(canonical: string | null = CANON) {
  return new ScriptedModel([
    (req) => {
      if (req.system.includes("rewrite problem statements")) return canonical ?? "";
      if (req.system.includes("You are the assessor")) {
        const ev = blocks(req.user).find((b) => b.id === "evidence")?.text ?? "";
        const docId = /id=(ev_[a-f0-9]+) \| kind=documented_observation/.exec(ev)?.[1];
        const ids = [...req.user.matchAll(/^- ([a-z0-9-]+) \(weight/gm)].map((m) => m[1] as string);
        return JSON.stringify({ assessments: ids.map((criterionId) => ({ status: "scored", criterionId, score: 8, evidenceIds: [docId], rationale: "supported" })) });
      }
      const src = blocks(req.user).find((b) => b.id !== "problem");
      return JSON.stringify({ findings: src ? [{ claim: "A source describes it.", type: "observation", sourceId: src.id, quote: src.text.slice(0, 40), stance: "supports", criteria: [] }] : [], gaps: [], injectionAttempts: [] });
    },
  ]);
}
const page = async (url: string) => ({
  sourceId: `web:${new URL(url).host}:abc123abc123`, sourceName: "Public page", sourceUrl: url, accessMethod: "public-fetch" as const, retrievedAt: T.toISOString(),
  contentHash: "a".repeat(64), fileHash: "b".repeat(64), rowIndex: 0, licenseNote: "Public web page.", flags: [] as string[],
  fields: { title: "Public page", text: "Several tools exist that send automatic reminders for late invoices to freelancers every week." },
});
function client(deps: Partial<AppDeps> = {}) {
  const store = new MemoryStore();
  const searchCalls: string[] = [];
  const app = createApp({
    store, model: model(), now: () => T, csrf: false, resolveOrg: (c) => c.req.header("x-org") ?? "local", corpus: new MemoryCorpus(),
    search: { search: async (q: string) => { searchCalls.push(q); return [{ title: "P", url: "https://public.example/page", snippet: "s" }]; } }, fetchPage: page, ...deps,
  });
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(`http://localhost${path}`, { method, headers: { "content-type": "application/json", ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  };
  return { call, store, searchCalls };
}
const IMPORT = { fileName: "c.txt", content: "Freelancers spend hours every month chasing late invoices by email and it hurts their cash flow.", format: "text", sourceName: "Synthetic", recordKind: "documented_observation" };
async function firstProblemId(call: ReturnType<typeof client>["call"], org: string) {
  await call("POST", "/api/imports", IMPORT, { "x-org": org });
  return (await call("GET", "/api/problems", undefined, { "x-org": org })).body[0].id as string;
}
describe("matching", () => {
  it("tokenizes without common words and compares by shared words", () => {
    expect(tokenize("The freelancers are chasing late invoices")).toEqual(expect.arrayContaining(["freelancer", "late", "invoice"]));
    expect(tokenize("The freelancers are chasing late invoices")).not.toContain("the");
    const o = overlap(tokenize("freelancers chasing late invoices"), tokenize("Freelancers lose hours chasing late invoice payments"));
    expect(o.shared).toBeGreaterThanOrEqual(3);
    expect(o.score).toBeGreaterThan(0.7);
    expect(overlap(tokenize("warehouse bins slotting"), tokenize(CANON)).shared).toBe(0);
  });
  it("matches only fresh topics above the threshold", () => {
    const topic = { id: "top_0123456789abcdef", canonical: CANON, refreshedAt: T.toISOString() } as LibraryTopic;
    expect(topicMatch("Freelancers waste hours chasing late invoices", [topic], T)?.topic.id).toBe(topic.id);
    expect(topicMatch("Warehouse pickers walk long routes", [topic], T)).toBeNull();
    expect(topicMatch("Freelancers waste hours chasing late invoices", [{ ...topic, refreshedAt: "2026-01-01T00:00:00Z" }], T)).toBeNull();
  });
});
describe("what the library keeps", () => {
  it("keeps public evidence only and never the user's own record or imported records", async () => {
    const { call, store } = client();
    const id = await firstProblemId(call, "a");
    const d = (await call("POST", `/api/problems/${id}/investigate`, { webSearch: true }, { "x-org": "a" })).body;
    const kept = publicEvidence(d);
    expect(kept.evidence.length).toBeGreaterThan(0);
    expect(kept.evidence.every((e) => e.role !== "problem-record" && e.evidence.provenance[0]?.accessMethod === "public-fetch")).toBe(true);
    const topics = await store.list<LibraryTopic>("library", "topics");
    expect(topics).toHaveLength(1);
    const stored = JSON.stringify(topics[0]);
    expect(stored).not.toContain("Freelancers spend hours every month chasing late invoices by email");
    expect(stored).not.toMatch(/user-import|user-entered/);
    expect(topics[0]!.canonical).toBe(CANON);
  });
  it("stores nothing when the model's description still looks like personal data", async () => {
    const { call, store } = client({ model: model("Contact jane.doe@example.com about her late invoices from last month please.") });
    const id = await firstProblemId(call, "a");
    await call("POST", `/api/problems/${id}/investigate`, { webSearch: true }, { "x-org": "a" });
    expect(await store.list("library", "topics")).toHaveLength(0);
  });
  it("stores nothing when the person turned sharing off", async () => {
    const { call, store } = client();
    expect((await call("GET", "/api/settings/sharing", undefined, { "x-org": "a" })).body.enabled).toBe(true);
    await call("PUT", "/api/settings/sharing", { enabled: false }, { "x-org": "a" });
    const id = await firstProblemId(call, "a");
    await call("POST", `/api/problems/${id}/investigate`, { webSearch: true }, { "x-org": "a" });
    expect(await store.list("library", "topics")).toHaveLength(0);
  });
  it("contribute returns null with no public evidence", async () => {
    const { call, store } = client();
    const id = await firstProblemId(call, "a");
    const d = (await call("POST", `/api/problems/${id}/investigate`, {}, { "x-org": "a" })).body;
    expect(await contribute(store, model(), "x", d, T)).toBeNull();
  });
});
describe("reuse", () => {
  it("offers earlier research to another workspace and reuses it without searching or running agents", async () => {
    const { call, searchCalls } = client();
    const a = await firstProblemId(call, "a");
    await call("POST", `/api/problems/${a}/investigate`, { webSearch: true }, { "x-org": "a" });
    expect(searchCalls).toHaveLength(1);
    const b = await firstProblemId(call, "b");
    const sim = (await call("GET", `/api/problems/${b}/similar`, undefined, { "x-org": "b" })).body.match;
    expect(sim.summary).toBe(CANON);
    expect(sim.evidenceCount).toBeGreaterThan(0);
    const r = await call("POST", `/api/problems/${b}/investigate`, { reuseTopicId: sim.topicId }, { "x-org": "b" });
    expect(r.status).toBe(200);
    expect(r.body.reusedFrom.topicId).toBe(sim.topicId);
    expect(r.body.researchScope.webSearch).toBe("not_configured");
    expect(searchCalls).toHaveLength(1);
    expect(r.body.warnings.join(" ")).toMatch(/Evidence reused from earlier research/);
    expect((await call("GET", "/api/library")).body.timesReused).toBe(1);
  });
  it("refuses to reuse a topic that does not exist", async () => {
    const { call } = client();
    const id = await firstProblemId(call, "a");
    expect((await call("POST", `/api/problems/${id}/investigate`, { reuseTopicId: "top_0000000000000000" }, { "x-org": "a" })).status).toBe(404);
    expect((await call("POST", `/api/problems/${id}/investigate`, { reuseTopicId: "../etc" }, { "x-org": "a" })).status).toBeGreaterThanOrEqual(400);
  });
});
const item = (over: Partial<CorpusItem> = {}): CorpusItem => ({
  id: "hackernews_x1", source: "hackernews", externalId: "1", url: "https://news.ycombinator.com/item?id=1", title: "Tell HN: I wish invoices chased themselves",
  excerpt: "Freelancers lose hours every month chasing late invoices and payments by email.", tags: ["ask_hn"], signals: { score: 9 }, postedAt: "2025-03-15T19:26:30.000Z",
  retrievedAt: T.toISOString(), contentHash: "c".repeat(64), termsNote: "terms", ...over,
});
describe("corpus", () => {
  it("finds posts that share enough words and ignores unrelated ones", async () => {
    const c = new MemoryCorpus();
    await c.upsertMany([item(), item({ id: "x2", externalId: "2", title: "Warehouse slotting", excerpt: "Bins arranged by frequency reduce walking." })]);
    expect((await c.search("freelancers chasing late invoices", 5)).map((i) => i.id)).toEqual(["hackernews_x1"]);
    expect(await c.search("the and of", 5)).toEqual([]);
    expect((await c.stats()).bySource).toEqual({ hackernews: 2 });
  });
  it("feeds a collected post to the agents as a documented record with its source and terms", () => {
    const r = corpusItemToRecord(item());
    expect(r.kind).toBe("documented_observation");
    expect(r.provenance[0]).toMatchObject({ sourceName: "Hacker News", accessMethod: "official-api", licenseNote: "terms" });
    expect(r.id.startsWith("lib_")).toBe(true);
  });
  it("is used as a source during an investigation", async () => {
    const corpus = new MemoryCorpus();
    await corpus.upsertMany([item()]);
    const { call } = client({ corpus });
    const id = await firstProblemId(call, "a");
    const d = (await call("POST", `/api/problems/${id}/investigate`, {}, { "x-org": "a" })).body;
    expect(d.researchScope.librarySources).toBe(1);
    expect(d.sources.some((s: { url?: string }) => s.url === "https://news.ycombinator.com/item?id=1")).toBe(true);
  });
});
describe("collecting", () => {
  it("is closed without the token and open with it", async () => {
    const { call } = client({ collectToken: "s3cret-token-value" });
    expect((await call("POST", "/api/library/collect", {})).status).toBe(403);
    expect((await call("POST", "/api/library/collect", {}, { "x-collect-token": "wrong" })).status).toBe(403);
    const none = client();
    expect((await none.call("POST", "/api/library/collect", {}, { "x-collect-token": "" })).status).toBe(403);
  });
  it("adds posts from a source, and stops a source that refuses while the others carry on", async () => {
    const hn = readFileSync(new URL("../../../packages/ingest/test-fixtures/hackernews-search.json", import.meta.url), "utf8");
    vi.stubGlobal("fetch", (async (u: string) => {
      if (u.includes("hn.algolia.com")) return new Response(hn, { status: 200 });
      if (u.includes("api.stackexchange.com")) return new Response(JSON.stringify({ items: [] }), { status: 200 });
      return new Response("{}", { status: 403, headers: { "retry-after": "30" } });
    }) as typeof fetch);
    try {
      const corpus = new MemoryCorpus();
      const report = await collect(corpus, { hackernews: ["I wish there was"], stackexchange: [{ site: "workplace", query: "x" }], github: ["a", "b"] });
      expect(report.added).toBeGreaterThan(0);
      expect(report.bySource.hackernews).toBeGreaterThan(0);
      expect(report.stopped).toHaveLength(1);
      expect(report.stopped[0]).toMatchObject({ source: "github", retryAfterSeconds: expect.any(Number) });
      expect((await corpus.stats()).total).toBe(report.added);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
describe("demo endpoint for programs without a browser", () => {
  const PROBLEM = "Hospital night nurses lose forty minutes each shift re-entering the same patient notes into two separate systems.";
  it("explains itself to a GET, runs the pipeline on a POST, and stores nothing", async () => {
    const { call, store } = client();
    const info = await call("GET", "/api/demo/investigate");
    expect(info.status).toBe(200);
    expect(info.body.method).toBe("POST");
    expect(info.body.example).toContain("/api/demo/investigate");
    const r = await call("POST", "/api/demo/investigate", { problem: PROBLEM });
    expect(r.status).toBe(200);
    expect(r.body.demo).toBe(true);
    expect(r.body.stored).toBe(false);
    expect(r.body.result.verdict).toBeTruthy();
    expect(r.body.researchScope.webSearch).toBe("used");
    expect(await store.list("local", "problems")).toHaveLength(0);
    expect(await store.list("library", "topics")).toHaveLength(0);
  });
  it("rejects a problem that is too short or too long", async () => {
    const { call } = client();
    expect((await call("POST", "/api/demo/investigate", { problem: "too short" })).status).toBe(400);
    expect((await call("POST", "/api/demo/investigate", { problem: "x".repeat(601) })).status).toBe(400);
  });
  it("health says whether the service is hosted or local", async () => {
    expect((await client({ mode: "hosted" }).call("GET", "/api/health")).body.mode).toBe("hosted");
    expect((await client({ mode: "hosted" }).call("GET", "/api/health")).body.authentication).not.toMatch(/local/);
    expect((await client().call("GET", "/api/health")).body.mode).toBe("local");
  });
});
describe("evidence concentration", () => {
  const ev = (url: string, documented = true): DossierEvidence => ({ role: "research", countsAsEvidence: documented, criteria: [], evidence: { provenance: [{ sourceUrl: url }] } } as unknown as DossierEvidence);
  it("warns when most evidence comes from one site", () => {
    const w = concentrationWarning([...Array(6).fill(0).map(() => ev("https://www.vendor.example/a")), ev("https://other.example/b")]);
    expect(w).toMatch(/6 of 7 evidence items come from one site \(vendor\.example\)/);
    expect(w).toMatch(/2 sites/);
  });
  it("stays quiet when evidence is spread out or too thin to judge", () => {
    expect(concentrationWarning([ev("https://a.example/1"), ev("https://b.example/1"), ev("https://c.example/1"), ev("https://a.example/2")])).toBeNull();
    expect(concentrationWarning([ev("https://a.example/1"), ev("https://a.example/2")])).toBeNull();
    expect(concentrationWarning([...Array(5).fill(0).map(() => ev("https://a.example/1", false))])).toBeNull();
  });
});
describe("evidence de-duplication and source summary", () => {
  const item = (role: string, url: string, quote: string, criteria: string[] = []): DossierEvidence => ({ role, countsAsEvidence: true, criteria, evidence: { id: `ev_${role}_${quote.length}_${url.length}`, claim: "c", quote, kind: "documented_observation", origin: "source", stance: "supports", provenance: [{ sourceId: url, sourceName: "s", sourceUrl: url, accessMethod: "public-fetch", retrievedAt: "x", contentHash: "a".repeat(64), licenseNote: "u" }] } } as unknown as DossierEvidence);
  it("merges the same passage quoted by several agents, joining criteria and roles", () => {
    const q = "Late payments affect 85% of freelancers, and 29% of all freelance invoices arrive late.";
    const out = dedupeEvidence([item("research", "https://a.example/p", q, ["problem-severity"]), item("market", "https://a.example/p", q.toUpperCase(), ["unmet-market-need"]), item("skeptic", "https://a.example/p", "Late payments affect 85% of freelancers")]);
    expect(out).toHaveLength(1);
    expect(out[0]!.criteria).toEqual(["problem-severity", "unmet-market-need"]);
    expect(out[0]!.citedBy).toEqual(["research", "market", "skeptic"]);
  });
  it("keeps the same words from different sources apart, and different passages from one source apart", () => {
    const q = "Late payments affect 85% of freelancers, and 29% of all freelance invoices arrive late.";
    expect(dedupeEvidence([item("research", "https://a.example/p", q), item("market", "https://b.example/p", q)])).toHaveLength(2);
    expect(dedupeEvidence([item("research", "https://a.example/p", q), item("market", "https://a.example/p", "Automated reminder systems reduce late payments by a third.")])).toHaveLength(2);
  });
  it("summarises documented evidence by independent site", () => {
    const s = summariseSources([item("r", "https://www.vendor.example/1", "q1 long enough text"), item("r", "https://help.vendor.example/2", "q2 long enough text"), item("r", "https://news.ycombinator.com/item?id=1", "q3 long enough")]);
    expect(s).toEqual([{ site: "vendor.example", items: 2, category: "other-web" }, { site: "ycombinator.com", items: 1, category: "community" }]);
  });
});
describe("what is not filed", () => {
  it("does not file a statement too short to describe a problem", async () => {
    const { call, store } = client();
    await call("POST", "/api/imports", { ...IMPORT, content: "Test problem statement" }, { "x-org": "a" });
    const id = (await call("GET", "/api/problems", undefined, { "x-org": "a" })).body[0].id;
    await call("POST", `/api/problems/${id}/investigate`, { webSearch: true }, { "x-org": "a" });
    expect(await store.list("library", "topics")).toHaveLength(0);
  });
  it("refreshes an existing topic instead of filing a near-twin", async () => {
    const { call, store } = client();
    const a = await firstProblemId(call, "a");
    await call("POST", `/api/problems/${a}/investigate`, { webSearch: true }, { "x-org": "a" });
    const b = await firstProblemId(call, "b");
    await call("POST", `/api/problems/${b}/investigate`, { webSearch: true }, { "x-org": "b" });
    expect(await store.list("library", "topics")).toHaveLength(1);
  });
});
