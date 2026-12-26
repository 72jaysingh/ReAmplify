import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ScriptedModel } from "@reamplify/agents";
import { createApp, FileStore, MemoryStore, type AppDeps } from "./index.js";

// ScriptedModel is a test double standing in for a language model.
const CSV = [
  "Problem",
  '"Freelancers spend hours every month chasing late invoices by email and it hurts their cash flow."',
  '"Small agencies report that unpaid client invoices delay payroll every single quarter."',
  '"Existing invoicing tools send reminders automatically but clients still ignore the emails."',
].join("\n");

function blocks(user: string) {
  const re = /<<DATA ([a-f0-9]+) id="([^"]*)" label="[^"]*">>\n([\s\S]*?)\n<<END \1>>/g;
  const out: { id: string; text: string }[] = [];
  for (let m = re.exec(user); m; m = re.exec(user)) out.push({ id: m[2] as string, text: m[3] as string });
  return out;
}

function honestModel() {
  return new ScriptedModel([
    (req) => {
      if (req.system.includes("You are the assessor")) {
        const ev = blocks(req.user).find((b) => b.id === "evidence")?.text ?? "";
        const docId = /id=(ev_[a-f0-9]+) \| kind=documented_observation/.exec(ev)?.[1];
        const ids = [...req.user.matchAll(/^- ([a-z0-9-]+) \(weight/gm)].map((m) => m[1] as string);
        return JSON.stringify({ assessments: ids.map((criterionId) => ({ status: "scored", criterionId, score: 9, evidenceIds: [docId], rationale: "supported by the cited observation" })) });
      }
      if (req.system.includes("Repository Analyst")) {
        const f = blocks(req.user)[0];
        return JSON.stringify({ status: "implemented", fileId: f?.id, quote: f?.text.slice(0, 30), explanation: "Matching code." });
      }
      const src = blocks(req.user).find((b) => b.id !== "problem");
      return JSON.stringify({ findings: src ? [{ claim: "A source describes it.", type: "observation", sourceId: src.id, quote: src.text.slice(0, 40), stance: "supports", criteria: [] }] : [], gaps: [], injectionAttempts: [] });
    },
  ]);
}

const T = new Date("2026-12-10T10:00:00Z");
const J = { "content-type": "application/json" };
const BASE = "http://localhost";

function client(deps: Partial<AppDeps> = {}) {
  const app = createApp({ store: new MemoryStore(), model: honestModel(), now: () => T, resolveOrg: (c) => c.req.header("x-org") ?? "local", csrf: false, ...deps });
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(`${BASE}${path}`, { method, headers: { ...J, ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  };
  return { app, call };
}

const importBody = { fileName: "c.csv", content: CSV, format: "csv", sourceName: "Synthetic" };

describe("host guard", () => {
  it("rejects unknown Host and Origin headers (DNS rebinding), allows localhost", async () => {
    const { app } = client();
    expect((await app.request("http://evil.example/api/health")).status).toBe(403);
    expect((await app.request(`${BASE}/api/health`, { headers: { origin: "http://evil.example" } })).status).toBe(403);
    expect((await app.request(`${BASE}/api/health`, { headers: { origin: "http://localhost:5173" } })).status).toBe(200);
    expect((await app.request("http://127.0.0.1:8787/api/health")).status).toBe(200);
  });
  it("health states plainly that local mode has no sign-in", async () => {
    const r = await client().call("GET", "/api/health");
    expect(r.body.authentication).toMatch(/none/);
    expect(r.body.webSearch).toBe("not_configured");
  });
});

describe("imports and problems", () => {
  it("imports, stores and lists problems with provenance, idempotently", async () => {
    const { call } = client();
    const a = await call("POST", "/api/imports", importBody);
    expect(a.status).toBe(200);
    expect(a.body.stored).toBe(3);
    expect(a.body.report.skipped).toEqual([]);
    await call("POST", "/api/imports", importBody);
    const list = await call("GET", "/api/problems");
    expect(list.body).toHaveLength(3);
    expect(list.body[0].provenance[0].accessMethod).toBe("user-import");
    expect((await call("GET", "/api/problems?q=payroll")).body).toHaveLength(1);
    expect((await call("GET", `/api/problems/${list.body[0].id}`)).status).toBe(200);
    expect((await call("GET", "/api/problems/nope")).status).toBe(404);
  });
  it("asks for a mapping instead of guessing, then imports with one", async () => {
    const { call } = client();
    const odd = { fileName: "o.csv", content: "colA,colB\nhello world problem,x\n", format: "csv", sourceName: "S" };
    const a = await call("POST", "/api/imports", odd);
    expect(a.body.report.needsMapping).toBe(true);
    expect(a.body.stored).toBe(0);
    const b = await call("POST", "/api/imports", { ...odd, profile: { id: "p", sourceName: "S", format: "csv", statementFields: ["colA"] } });
    expect(b.body.stored).toBe(1);
  });
  it("rejects malformed requests with field-level errors, and bad JSON", async () => {
    const { call, app } = client();
    const r = await call("POST", "/api/imports", { fileName: "x", content: "", format: "pdf", sourceName: "" });
    expect(r.status).toBe(400);
    expect(r.body.issues.length).toBeGreaterThan(0);
    const bad = await app.request(`${BASE}/api/imports`, { method: "POST", headers: J, body: "{nope" });
    expect(bad.status).toBe(400);
  });
  it("a user idea is stored as a hypothesis", async () => {
    const { call } = client();
    const r = await call("POST", "/api/problems", { text: "Judges cannot verify which demo claims are real" });
    expect(r.status).toBe(201);
    expect(r.body.kind).toBe("hypothesis");
    expect((await call("GET", "/api/problems?kind=hypothesis")).body).toHaveLength(1);
    expect((await call("GET", "/api/problems?kind=documented_observation")).body).toHaveLength(0);
  });
  it("isolates organisations from each other", async () => {
    const { call } = client();
    await call("POST", "/api/imports", importBody, { "x-org": "orgA" });
    expect((await call("GET", "/api/problems", undefined, { "x-org": "orgA" })).body).toHaveLength(3);
    expect((await call("GET", "/api/problems", undefined, { "x-org": "orgB" })).body).toHaveLength(0);
    const id = (await call("GET", "/api/problems", undefined, { "x-org": "orgA" })).body[0].id;
    expect((await call("GET", `/api/problems/${id}`, undefined, { "x-org": "orgB" })).status).toBe(404);
    expect((await call("DELETE", `/api/problems/${id}`, undefined, { "x-org": "orgB" })).status).toBe(404);
  });
});

describe("related publications (Crossref leads)", () => {
  const lookup = (calls: string[]) => async (query: string) => {
    calls.push(query);
    return { query, examined: 25, leads: [{ doi: "10.1/x", title: "Late payment and small firms", year: 2020, url: "https://doi.org/10.1/x", venue: null, type: "journal-article", abstractExcerpt: null, matchedTerms: ["late"], countsAsEvidence: false as const }],
      provenance: { sourceName: "Crossref REST API" as const, accessMethod: "public-api" as const, requestUrl: "https://api.crossref.org/works?x", retrievedAt: T.toISOString(), contentHash: "a".repeat(64), termsNote: "t" } };
  };
  it("looks up the statement's keywords once, then answers from the workspace cache", async () => {
    const calls: string[] = [];
    const { call } = client({ fetchPublications: lookup(calls) });
    const p = (await call("POST", "/api/problems", { text: "Freelancers spend hours every month chasing late invoices." })).body;
    const a = await call("GET", `/api/problems/${p.id}/publications`);
    expect(a.status).toBe(200);
    expect(a.body.cached).toBe(false);
    expect(a.body.query).toBe("freelancers spend hours month chasing late invoices");
    expect(a.body.leads[0].countsAsEvidence).toBe(false);
    expect(a.body.provenance.sourceName).toBe("Crossref REST API");
    const b = await call("GET", `/api/problems/${p.id}/publications`);
    expect(b.body.cached).toBe(true);
    expect(calls).toHaveLength(1);
    await call("GET", `/api/problems/${p.id}/publications?q=${encodeURIComponent("late payment small firms")}`);
    expect(calls).toEqual(["freelancers spend hours month chasing late invoices", "late payment small firms"]);
    expect((await call("GET", "/api/data/export")).body.counts.publications).toBe(2);
  });
  it("answers 404 for another workspace's problem and 503 when Crossref refuses", async () => {
    const { SourceError } = await import("@reamplify/ingest");
    const { call } = client({ fetchPublications: async () => { throw new SourceError("Crossref is limiting requests right now. Try again in a minute.", 60); } });
    const p = (await call("POST", "/api/problems", { text: "Students miss placement deadlines." }, { "x-org": "orgA" })).body;
    expect((await call("GET", `/api/problems/${p.id}/publications`, undefined, { "x-org": "orgB" })).status).toBe(404);
    const r = await call("GET", `/api/problems/${p.id}/publications`, undefined, { "x-org": "orgA" });
    expect(r.status).toBe(503);
    expect(r.body.error).toMatch(/limiting/);
  });
});

describe("rubrics are immutable and versioned", () => {
  it("seeds the proposal rubric and enforces the next version number", async () => {
    const { call } = client();
    const list = await call("GET", "/api/rubrics");
    expect(list.body[0].id).toBe("zecode-problem-discovery");
    const v1 = list.body[0];
    const v2 = { ...v1, version: v1.version + 1, thresholds: { ...v1.thresholds, qualify: 75 } };
    expect((await call("POST", "/api/rubrics", v2)).status).toBe(201);
    expect((await call("POST", "/api/rubrics", v2)).status).toBe(409);
    expect((await call("POST", "/api/rubrics", { ...v1, version: v1.version + 4 })).status).toBe(409);
    expect((await call("POST", "/api/rubrics", { ...v1, version: v1.version + 2, criteria: v1.criteria.slice(1) })).status).toBe(400);
    const versions = await call("GET", "/api/rubrics/zecode-problem-discovery");
    expect(versions.body.map((x: any) => x.rubric.version)).toEqual([v1.version, v1.version + 1]);
    expect(versions.body[0].hash).not.toBe(versions.body[1].hash);
  });
});

describe("investigate with web search", () => {
  const page = async (url: string) => ({
    sourceId: `web:${new URL(url).host}:abc123abc123`, sourceName: "Stub page", sourceUrl: url, accessMethod: "public-fetch" as const, retrievedAt: T.toISOString(),
    contentHash: "a".repeat(64), fileHash: "b".repeat(64), rowIndex: 0, licenseNote: "Public web page. Terms not reviewed.", flags: [] as string[],
    fields: { title: "Stub page", text: "Several tools exist that send automatic reminders for late invoices to freelancers every week." },
  });
  const stubSearch = (calls: string[]) => ({ search: async (q: string) => { calls.push(q); return [{ title: "Stub", url: "https://stub.example/page", snippet: "s" }]; } });

  it("does not search unless the request asks for it, even when a provider is configured", async () => {
    const calls: string[] = [];
    const { call } = client({ search: stubSearch(calls), searchLabel: "stub (keyed)", fetchPage: page });
    await call("POST", "/api/imports", importBody);
    const id = (await call("GET", "/api/problems")).body[0].id;
    const r = await call("POST", `/api/problems/${id}/investigate`, {});
    expect(r.status).toBe(200);
    expect(calls).toHaveLength(0);
    expect(r.body.researchScope.webSearch).toBe("not_configured");
    expect((await call("GET", "/api/health")).body.webSearch).toBe("stub (keyed)");
  });

  it("searches, reads the returned page and records it as a source when asked", async () => {
    const calls: string[] = [];
    const { call } = client({ search: stubSearch(calls), fetchPage: page });
    await call("POST", "/api/imports", importBody);
    const id = (await call("GET", "/api/problems")).body[0].id;
    const r = await call("POST", `/api/problems/${id}/investigate`, { webSearch: true });
    expect(r.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(r.body.researchScope.webSearch).toBe("used");
    expect(r.body.sources.some((s: any) => s.url === "https://stub.example/page" && s.accessMethod === "public-fetch")).toBe(true);
  });

  it("answers 503 when search is requested but not configured", async () => {
    const { call } = client({ search: null });
    await call("POST", "/api/imports", importBody);
    const id = (await call("GET", "/api/problems")).body[0].id;
    const r = await call("POST", `/api/problems/${id}/investigate`, { webSearch: true });
    expect(r.status).toBe(503);
    expect(r.body.error).toMatch(/Web search is not configured/);
  });

  it("reports a failing search provider in the dossier instead of failing the run", async () => {
    const { call } = client({ search: { search: async () => { throw new Error("Web search limit reached (HTTP 429)."); } }, fetchPage: page });
    await call("POST", "/api/imports", importBody);
    const id = (await call("GET", "/api/problems")).body[0].id;
    const r = await call("POST", `/api/problems/${id}/investigate`, { webSearch: true });
    expect(r.status).toBe(200);
    expect(r.body.researchScope.webSearch).toBe("failed");
    expect(r.body.warnings.join(" ")).toMatch(/Web search failed: Web search limit reached/);
  });
});

describe("investigate", () => {
  it("runs the pipeline, stores the dossier and returns an engine-computed verdict", async () => {
    const { call } = client();
    await call("POST", "/api/imports", importBody);
    const id = (await call("GET", "/api/problems")).body[0].id;
    const r = await call("POST", `/api/problems/${id}/investigate`, {});
    expect(r.status).toBe(200);
    expect(r.body.result.rubricVersion).toBe(2);
    expect(r.body.researchScope.webSearch).toBe("not_configured");
    expect(["Qualified", "Rejected", "Requires further investigation"]).toContain(r.body.result.verdict);
    const got = await call("GET", `/api/dossiers/${r.body.id}`);
    expect(got.body.result.rubricHash).toBe(r.body.result.rubricHash);
    expect((await call("GET", `/api/problems/${id}`)).body.dossiers).toHaveLength(1);
  });
  it("answers 503 with a clear message when no model is configured, and 404 for unknown problems", async () => {
    const { call } = client({ model: null });
    await call("POST", "/api/imports", importBody);
    const id = (await call("GET", "/api/problems")).body[0].id;
    const r = await call("POST", `/api/problems/${id}/investigate`, {});
    expect(r.status).toBe(503);
    expect(r.body.error).toMatch(/No model is configured/);
    expect((await client().call("POST", "/api/problems/nope/investigate", {})).status).toBe(404);
  });
  it("reports pages it cannot fetch instead of failing, and refuses nothing silently", async () => {
    const { call } = client({ fetchPage: async () => { throw new Error("robots.txt disallows fetching /x."); } });
    await call("POST", "/api/imports", importBody);
    const id = (await call("GET", "/api/problems")).body[0].id;
    const r = await call("POST", `/api/problems/${id}/investigate`, { urls: ["https://example.test/x"] });
    expect(r.status).toBe(200);
    expect(r.body.warnings.join(" ")).toMatch(/Could not read https:\/\/example.test\/x: robots.txt disallows/);
  });
});

// ---------------- Evaluator ----------------
const rubricBody = {
  id: "round-rubric", name: "Round rubric", version: 1, totalWeight: 2,
  criteria: [{ id: "problem-authenticity", name: "Problem authenticity", weight: 1, requiresIndependentEvidence: true }, { id: "problem-severity", name: "Problem severity", weight: 1 }],
  thresholds: { qualify: 1.4, reject: 0.5, minCoverage: 0.5 }, mandatoryRejectionRules: [], officialCriteria: false,
};
const baseRound = { roundName: "Idea round", stage: "problem-only", requiredArtifacts: ["problem_statement"], permittedArtifacts: ["pitch_deck"], videoSubstitutesDeployment: false, mandatoryTechnologies: [], evidenceStandard: "", rubric: rubricBody };

let repoRoot: string;
beforeAll(async () => {
  repoRoot = await mkdtemp(join(tmpdir(), "reamplify-srv-"));
  const put = async (rel: string, content: string) => { const p = join(repoRoot, rel); await mkdir(dirname(p), { recursive: true }); await writeFile(p, content); };
  await put("package.json", JSON.stringify({ dependencies: { "aws-amplify": "^6" } }));
  await put("src/app.ts", "import { Amplify } from 'aws-amplify';\nAmplify.configure({});\nexport function chaseLateInvoices() { return 1; }\n");
});
afterAll(() => rm(repoRoot, { recursive: true, force: true }));
const repoProvider = async () => ({ dir: repoRoot, cleanup: async () => undefined });

async function setup(round: object = baseRound, deps: Partial<AppDeps> = {}) {
  const c = client({ repoProvider, ...deps });
  const comp = await c.call("POST", "/api/competitions", { name: "Hack" });
  const r = await c.call("POST", `/api/competitions/${comp.body.id}/rounds`, round);
  expect(r.status).toBe(201);
  return { ...c, round: r.body };
}

describe("evaluator workflow", () => {
  it("does not penalise or read artifacts the round does not allow, and never finalises a decision itself", async () => {
    const { call, round } = await setup();
    const sub = await call("POST", `/api/rounds/${round.id}/submissions`, {
      team: "Team A",
      artifacts: [
        { type: "problem_statement", text: "Freelancers lose hours chasing late invoices every single month." },
        { type: "github_repository", url: "https://github.com/a/b" },
      ],
    });
    expect(sub.status).toBe(201);
    const ev = await call("POST", `/api/submissions/${sub.body.id}/evaluate`, {});
    expect(ev.status).toBe(200);
    const e = ev.body.evaluation;
    expect(e.artifacts.find((a: any) => a.artifact === "github_repository").outcome).toBe("ignored_not_permitted");
    expect(e.notAnalysed.map((n: any) => n.type)).toEqual(["github_repository"]);
    expect(e.repo).toBeNull();
    expect(e.artifacts.some((a: any) => a.eligibilityGap)).toBe(false);
    expect(e.recommendation.humanDecisionRequired).toBe(true);
    expect(ev.body.decision.humanDecision).toBeUndefined();
    const list = await call("GET", `/api/rounds/${round.id}/submissions`);
    expect(list.body[0]).toMatchObject({ team: "Team A", final: false, humanDecision: null });
  });

  it("a submission's own statements cannot establish an independent criterion", async () => {
    const { call, round } = await setup();
    const sub = await call("POST", `/api/rounds/${round.id}/submissions`, { team: "Team B", artifacts: [{ type: "problem_statement", text: "Freelancers lose hours chasing late invoices every single month." }] });
    const e = (await call("POST", `/api/submissions/${sub.body.id}/evaluate`, {})).body.evaluation;
    const auth = e.dossier.result.criteria.find((c: any) => c.criterionId === "problem-authenticity");
    expect(auth.status).toBe("unknown");
    expect(auth.downgraded).toBe(true);
    expect(e.dossier.evidence.some((x: any) => x.evidence.selfReported === true)).toBe(true);
    expect(e.recommendation.recommendation).toBe("hold_for_review");
  });

  it("independent imported records can back the criterion", async () => {
    const { call, round } = await setup();
    await call("POST", "/api/imports", importBody);
    const sub = await call("POST", `/api/rounds/${round.id}/submissions`, { team: "Team C", artifacts: [{ type: "problem_statement", text: "Freelancers spend hours every month chasing late invoices by email." }] });
    const e = (await call("POST", `/api/submissions/${sub.body.id}/evaluate`, {})).body.evaluation;
    expect(e.dossier.sources.some((s: any) => s.name.startsWith("Synthetic"))).toBe(true);
    expect(e.dossier.result.criteria.find((c: any) => c.criterionId === "problem-authenticity").status).toBe("scored");
  });

  it("a missing required artifact holds for review and is never a decline", async () => {
    const { call, round } = await setup({ ...baseRound, stage: "prototype-submission", requiredArtifacts: ["problem_statement", "github_repository"], permittedArtifacts: [] });
    const sub = await call("POST", `/api/rounds/${round.id}/submissions`, { team: "Team D", artifacts: [{ type: "problem_statement", text: "Freelancers lose hours chasing late invoices every single month." }] });
    const e = (await call("POST", `/api/submissions/${sub.body.id}/evaluate`, {})).body.evaluation;
    expect(e.artifacts.find((a: any) => a.artifact === "github_repository").eligibilityGap).toBe(true);
    expect(e.recommendation.recommendation).toBe("hold_for_review");
    expect(e.recommendation.reviewFlags.join(" ")).toMatch(/github_repository/);
  });

  it("reads the repository statically, caps claim status at partially verified, and caps technology at integrated", async () => {
    const { call, round } = await setup({
      ...baseRound, stage: "prototype-submission", requiredArtifacts: ["problem_statement", "github_repository"], permittedArtifacts: [],
      mandatoryTechnologies: [{ technology: "AWS Amplify", minimumLevel: 3, effect: "eligibility" }, { technology: "AWS Amplify (integrated)", minimumLevel: 2, effect: "scoring" }],
    });
    const sub = await call("POST", `/api/rounds/${round.id}/submissions`, {
      team: "Team E",
      artifacts: [{ type: "problem_statement", text: "We chase late invoices. We use AWS Amplify." }, { type: "github_repository", url: "https://github.com/a/b" }],
      claims: ["Chases late invoices automatically"],
    });
    const e = (await call("POST", `/api/submissions/${sub.body.id}/evaluate`, {})).body.evaluation;
    expect(e.repo.fileCount).toBeGreaterThan(0);
    const [needs3, needs2] = e.technology;
    expect(needs3.achieved.level).toBe(2);
    expect(needs3.status).toBe("partially_verified");
    expect(needs3.limits.join(" ")).toMatch(/cannot show that the code ran/);
    expect(needs2.status).toBe("verified");
    expect(e.implementation[0].status).toBe("partially_verified");
    expect(e.implementation.every((i: any) => i.status !== "verified" && i.status !== "confirmed_noncompliant")).toBe(true);
    expect(e.recommendation.recommendation).toBe("hold_for_review");
  });

  it("an unreadable repository is a retryable outage, not a verdict on the participant", async () => {
    const { call, round } = await setup(
      { ...baseRound, stage: "prototype-submission", requiredArtifacts: ["problem_statement", "github_repository"], permittedArtifacts: [], mandatoryTechnologies: [{ technology: "AWS Amplify", minimumLevel: 2, effect: "eligibility" }] },
      { repoProvider: async () => { throw new Error("git clone failed: not found"); } },
    );
    const sub = await call("POST", `/api/rounds/${round.id}/submissions`, { team: "Team F", artifacts: [{ type: "problem_statement", text: "We chase late invoices." }, { type: "github_repository", url: "https://github.com/a/b" }] });
    const e = (await call("POST", `/api/submissions/${sub.body.id}/evaluate`, {})).body.evaluation;
    expect(e.technology[0].status).toBe("unverified");
    expect(e.technology[0].status).not.toBe("confirmed_noncompliant");
    expect(e.recommendation.recommendation).not.toBe("recommend_decline");
    expect(e.warnings.join(" ")).toMatch(/could not be read/);
  });

  it("records a named human decision, flags an override, and takes appeals only with grounds", async () => {
    const { call, round } = await setup();
    const sub = await call("POST", `/api/rounds/${round.id}/submissions`, { team: "Team G", artifacts: [{ type: "problem_statement", text: "Freelancers lose hours chasing late invoices every single month." }] });
    const ev = (await call("POST", `/api/submissions/${sub.body.id}/evaluate`, {})).body;
    const id = ev.decision.id;
    expect((await call("POST", `/api/decisions/${id}/human`, { decidedBy: "  ", decision: "advance", reason: "ok" })).status).toBe(400);
    expect((await call("POST", `/api/decisions/${id}/human`, { decidedBy: "Asha", decision: "advance", reason: "" })).status).toBe(400);
    const done = await call("POST", `/api/decisions/${id}/human`, { decidedBy: "Asha", decision: "advance", reason: "Strong evidence in the interview notes." });
    expect(done.status).toBe(200);
    expect(done.body.overridden).toBe(true);
    expect(done.body.rubricHash).toBe(ev.evaluation.dossier.result.rubricHash);
    expect((await call("POST", `/api/decisions/${id}/appeals`, { openedBy: "Team G", grounds: "  " })).status).toBe(400);
    const ap = await call("POST", `/api/decisions/${id}/appeals`, { openedBy: "Team G", grounds: "Judged against the wrong round." });
    expect(ap.status).toBe(201);
    expect(ap.body.appeals).toHaveLength(1);
    const list = await call("GET", `/api/rounds/${round.id}/submissions`);
    expect(list.body[0]).toMatchObject({ final: true, humanDecision: "advance" });
  });

  it("rejects invalid round configuration", async () => {
    const { call } = client();
    const comp = await call("POST", "/api/competitions", { name: "Hack" });
    const bad = await call("POST", `/api/competitions/${comp.body.id}/rounds`, { ...baseRound, rubric: { ...rubricBody, totalWeight: 5 } });
    expect(bad.status).toBe(400);
    expect((await call("POST", `/api/competitions/nope/rounds`, baseRound)).status).toBe(404);
  });
});

describe("FileStore", () => {
  it("persists to disk, scopes by organisation and refuses unsafe keys", async () => {
    const dir = await mkdtemp(join(tmpdir(), "reamplify-fs-"));
    try {
      const s = new FileStore(dir);
      await s.put("orgA", "problems", "p1", { a: 1 });
      expect(await s.get("orgA", "problems", "p1")).toEqual({ a: 1 });
      expect(await s.get("orgB", "problems", "p1")).toBeUndefined();
      expect(await s.list("orgA", "problems")).toEqual([{ a: 1 }]);
      expect(await s.list("orgA", "nothing")).toEqual([]);
      await expect(s.put("orgA", "problems", "../escape", {})).rejects.toThrow(/Unsafe/);
      await expect(s.put("..", "problems", "x", {})).rejects.toThrow(/Unsafe/);
      await expect(s.get("orgA", "pro/blems", "x")).rejects.toThrow(/Unsafe/);
      expect(await s.delete("orgA", "problems", "p1")).toBe(true);
      expect(await s.delete("orgA", "problems", "p1")).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("cross-site request guard (no cookie) and security headers", () => {
  const make = () => createApp({ store: new MemoryStore(), model: honestModel(), now: () => T });
  const get = (app: ReturnType<typeof make>, path: string, headers: Record<string, string> = {}) => app.request(`${BASE}${path}`, { headers });
  const send = (app: ReturnType<typeof make>, method: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(`${BASE}${path}`, { method, headers: { ...J, ...headers }, body: JSON.stringify(body) });
  const WS = "ws_" + "A1b2C3d4E5".repeat(3);

  it("refuses requests that change data when the workspace header is missing, with a message the UI can show", async () => {
    const app = make();
    const r = await send(app, "POST", "/api/problems", { text: "An idea about invoices" });
    expect(r.status).toBe(403);
    const b = (await r.json()) as { code: string; error: string };
    expect(b.code).toBe("workspace_required");
    expect(b.error).toMatch(/local storage/);
    expect(b.error).not.toMatch(/cookie/i);
    expect((await send(app, "DELETE", "/api/problems/x", {})).status).toBe(403);
    expect((await send(app, "DELETE", "/api/data", { confirm: "DELETE MY DATA" })).status).toBe(403);
  });

  it("accepts a well-formed workspace header and refuses a malformed one", async () => {
    const app = make();
    const body = { text: "An idea about invoices" };
    expect((await send(app, "POST", "/api/problems", body, { "x-reamplify-workspace": WS })).status).toBe(201);
    expect((await send(app, "POST", "/api/problems", body, { "x-reamplify-workspace": "short" })).status).toBe(403);
    expect((await send(app, "POST", "/api/problems", body, { "x-reamplify-workspace": "ws_" + "!".repeat(30) })).status).toBe(403);
  });

  it("sets no cookie at all, and has no token or cookie-clearing route left", async () => {
    const app = make();
    const ok = await send(app, "POST", "/api/problems", { text: "An idea about invoices" }, { "x-reamplify-workspace": WS });
    expect(ok.headers.get("set-cookie")).toBeNull();
    const h = await get(app, "/api/health");
    expect(h.headers.get("set-cookie")).toBeNull();
    expect((await get(app, "/api/csrf")).status).toBe(404);
    expect((await send(app, "POST", "/api/csrf/clear", {})).status).toBe(403);
  });

  it("does not need the header to read", async () => {
    const app = make();
    expect((await get(app, "/api/problems")).status).toBe(200);
    expect((await get(app, "/api/health")).status).toBe(200);
  });

  it("adds security headers to every response", async () => {
    const r = await get(make(), "/api/health");
    const csp = r.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("permissions-policy")).toMatch(/camera=\(\)/);
    expect(r.headers.get("strict-transport-security")).toBeNull(); // plain http locally
  });
});

describe("your data: export and delete", () => {
  it("exports everything the organisation stored, and only that organisation's data", async () => {
    const { call, app } = client();
    await call("POST", "/api/imports", importBody, { "x-org": "orgA" });
    await call("POST", "/api/problems", { text: "An idea about invoices" }, { "x-org": "orgA" });
    const res = await app.request(`${BASE}/api/data/export`, { headers: { "x-org": "orgA" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="reamplify-export-2026-12-10\.json"/);
    const data = (await res.json()) as { format: string; counts: Record<string, number>; collections: { problems: unknown[]; imports: unknown[] } };
    expect(data.format).toBe("reamplify-export/1");
    expect(data.counts.problems).toBe(4);
    expect(data.collections.problems).toHaveLength(4);
    expect(data.collections.imports).toHaveLength(1);
    const other = (await call("GET", "/api/data/export", undefined, { "x-org": "orgB" })).body;
    expect(other.counts.problems).toBe(0);
  });

  it("deletes all of one organisation's data after an exact confirmation, and nobody else's", async () => {
    const { call } = client();
    await call("POST", "/api/imports", importBody, { "x-org": "orgA" });
    await call("POST", "/api/imports", importBody, { "x-org": "orgB" });
    expect((await call("DELETE", "/api/data", {}, { "x-org": "orgA" })).status).toBe(400);
    expect((await call("DELETE", "/api/data", { confirm: "delete my data" }, { "x-org": "orgA" })).status).toBe(400);
    expect((await call("GET", "/api/problems", undefined, { "x-org": "orgA" })).body).toHaveLength(3);
    const r = await call("DELETE", "/api/data", { confirm: "DELETE MY DATA" }, { "x-org": "orgA" });
    expect(r.status).toBe(200);
    expect(r.body.deleted.problems).toBe(3);
    expect(r.body.total).toBeGreaterThanOrEqual(4);
    expect((await call("GET", "/api/problems", undefined, { "x-org": "orgA" })).body).toHaveLength(0);
    expect((await call("GET", "/api/problems", undefined, { "x-org": "orgB" })).body).toHaveLength(3);
  });

  it("the file store removes an organisation's directory completely", async () => {
    const dir = await mkdtemp(join(tmpdir(), "reamplify-del-"));
    try {
      const s = new FileStore(dir);
      await s.put("orgA", "problems", "p1", { a: 1 });
      await s.put("orgA", "dossiers", "d1", { b: 2 });
      await s.put("orgB", "problems", "p1", { c: 3 });
      expect(await s.deleteAll("orgA")).toBe(2);
      expect(await s.list("orgA", "problems")).toEqual([]);
      expect(await s.get("orgB", "problems", "p1")).toEqual({ c: 3 });
      expect(await s.deleteAll("orgA")).toBe(0);
      await expect(s.deleteAll("..")).rejects.toThrow(/Unsafe/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
// ---------------- demo runs, jobs and the one-step sample evaluation ----------------
describe("demo evaluation and jobs", () => {
  const webPage = async (url: string) => ({ sourceId: `web:${new URL(url).host}:abc123abc123`, sourceName: "Stub page", sourceUrl: url, accessMethod: "public-fetch" as const, retrievedAt: T.toISOString(), contentHash: "a".repeat(64), fileHash: "b".repeat(64), rowIndex: 0, licenseNote: "Public web page.", flags: [] as string[], fields: { title: "Stub", text: "Night nurses report re-entering the same patient notes into two systems on every shift." } });
  const webSearch = { search: async () => [{ title: "Stub", url: "https://stub.example/page", snippet: "s" }] };
  it("GET explains the evaluation call, POST runs the real pipeline on the sample round and stores nothing", async () => {
    const store = new MemoryStore();
    const { call } = client({ repoProvider, store });
    const info = await call("GET", "/api/demo/evaluate");
    expect(info.body.method).toBe("POST");
    expect(info.body.defaults.claims).toHaveLength(4);
    const r = await call("POST", "/api/demo/evaluate", { claims: ["Exports a function named chaseLateInvoices.", "Includes an automated test file."] });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("done");
    expect(r.body.stored).toBe(false);
    expect(r.body.evaluation.repoAccess.status).toBe("read");
    expect(r.body.evaluation.implementation).toHaveLength(2);
    expect(r.body.evaluation.implementation[1].status).toBe("unverified");
    expect(r.body.evaluation.implementation[1].detail).toMatch(/not proof that it is absent/);
    expect(r.body.decision.status ?? r.body.decision.finalDecision ?? "open").not.toBe("final");
    expect(await store.list("local", "evaluations")).toHaveLength(0);
    const job = await call("GET", `/api/demo/jobs/${r.body.jobId}`);
    expect(job.body.status).toBe("done");
  });
  it("reports a repository that cannot be read as such, and leaves its claims unverified", async () => {
    const { call } = client({ repoProvider: async () => { const { RepoAccessError } = await import("@reamplify/verify"); throw new RepoAccessError("not_found_or_private", "GitHub has no public repository at a/b."); } });
    const r = await call("POST", "/api/demo/evaluate", { repository: "https://github.com/a/b" });
    expect(r.status).toBe(200);
    expect(r.body.evaluation.repoAccess).toMatchObject({ status: "not_found_or_private" });
    expect(r.body.evaluation.implementation).toEqual([]);
    expect(r.body.evaluation.warnings.join(" ")).toMatch(/could not be read/);
  });
  it("refuses a repository address that is not public GitHub before doing anything", async () => {
    const { call } = client({ repoProvider });
    expect((await call("POST", "/api/demo/evaluate", { repository: "https://gitlab.com/a/b" })).status).toBe(400);
  });
  it("answers 202 with a job to poll when the run takes longer than the wait budget, and the job finishes", async () => {
    const inner = honestModel();
    const slow = { id: "slow-test-model", generate: async (req: Parameters<typeof inner.generate>[0]) => { await new Promise((r) => setTimeout(r, 60)); return inner.generate(req); } };
    const { call } = client({ model: slow as never, jobWaitMs: 20, search: webSearch, fetchPage: webPage });
    const r = await call("POST", "/api/demo/investigate", { problem: "Hospital night nurses lose forty minutes each shift re-entering the same notes." });
    expect(r.status).toBe(202);
    expect(r.body.status).toBe("running");
    expect(r.body.statusUrl).toContain(`/api/demo/jobs/${r.body.jobId}`);
    let job;
    for (let i = 0; i < 100; i++) {
      job = await call("GET", `/api/demo/jobs/${r.body.jobId}`);
      if (job.body.status !== "running") break;
      await new Promise((res) => setTimeout(res, 50));
    }
    expect(job?.body.status).toBe("done");
    expect(job?.body.result.verdict).toBeTruthy();
  });
  it("a failed run is reported with a reason and a retry hint, not a bare error", async () => {
    const broken = new ScriptedModel([() => { throw new Error("All models failed: bedrock: throttled"); }]);
    const { call } = client({ model: broken as never, search: webSearch, fetchPage: webPage });
    const r = await call("POST", "/api/demo/investigate", { problem: "Hospital night nurses lose forty minutes each shift re-entering the same notes." });
    expect(r.status).toBe(500);
    expect(r.body).toMatchObject({ status: "failed", retryable: true });
    expect(r.body.error).toMatch(/Retry/);
    const job = await call("GET", `/api/demo/jobs/${r.body.jobId}`);
    expect(job.body.status).toBe("failed");
  });
  it("rejects malformed job ids and unknown jobs", async () => {
    const { call } = client();
    expect((await call("GET", "/api/demo/jobs/../../etc")).status).toBe(404);
    expect((await call("GET", "/api/demo/jobs/job_00000000000000000000")).status).toBe(404);
  });
  it("the one-step sample evaluation stores a normal evaluation the visitor can open and decide on", async () => {
    const { call } = client({ repoProvider });
    const r = await call("POST", "/api/sample/evaluation", {});
    expect(r.status).toBe(200);
    const got = await call("GET", `/api/evaluations/${r.body.evaluationId}`);
    expect(got.status).toBe(200);
    expect(got.body.evaluation.repoAccess.status).toBe("read");
    expect(got.body.decision).toBeTruthy();
  });
});
describe("demo retries", () => {
  it("sending the same request again while it runs returns the same job instead of starting a second run", async () => {
    let calls = 0;
    const inner = honestModel();
    const slow = { id: "slow", generate: async (req: Parameters<typeof inner.generate>[0]) => { calls++; await new Promise((r) => setTimeout(r, 40)); return inner.generate(req); } };
    const page = async (url: string) => ({ sourceId: `web:${new URL(url).host}:abc123abc123`, sourceName: "Stub", sourceUrl: url, accessMethod: "public-fetch" as const, retrievedAt: T.toISOString(), contentHash: "a".repeat(64), fileHash: "b".repeat(64), rowIndex: 0, licenseNote: "x", flags: [] as string[], fields: { title: "Stub", text: "Night nurses re-enter the same patient notes into two systems on every shift." } });
    const { call } = client({ model: slow as never, jobWaitMs: 10, search: { search: async () => [{ title: "S", url: "https://stub.example/p", snippet: "s" }] }, fetchPage: page });
    const body = { problem: "Hospital night nurses lose forty minutes each shift re-entering the same notes." };
    const a = await call("POST", "/api/demo/investigate", body);
    const b = await call("POST", "/api/demo/investigate", body);
    expect(a.status).toBe(202);
    expect(b.body.jobId).toBe(a.body.jobId);
    expect(b.body.repeated).toBe(true);
    for (let i = 0; i < 100; i++) { if ((await call("GET", `/api/demo/jobs/${a.body.jobId}`)).body.status === "done") break; await new Promise((r) => setTimeout(r, 30)); }
    const callsAfterFirst = calls;
    const c = await call("POST", "/api/demo/investigate", body);
    expect(c.status).toBe(200);
    expect(c.body.jobId).toBe(a.body.jobId);
    expect(calls).toBe(callsAfterFirst);
    const other = await call("POST", "/api/demo/investigate", { problem: "Warehouse pickers walk long routes because bins are not slotted by how often they are ordered." });
    expect(other.body.jobId).not.toBe(a.body.jobId);
  });
});
describe("demo limits", () => {
  it("counts a run once, not its repeats, refuses with 429 at the limit, and does not count a request that fails validation", async () => {
    let counted = 0;
    const limitDemo = async () => (++counted > 2 ? { error: "limit", code: "daily_limit_ip" } : null);
    const { call } = client({ limitDemo, repoProvider: async () => ({ dir: repoRoot, cleanup: async () => undefined }) });
    expect((await call("POST", "/api/demo/evaluate", { repository: "https://gitlab.com/a/b" })).status).toBe(400);
    expect(counted).toBe(0);
    const a = await call("POST", "/api/demo/evaluate", {});
    expect(a.status).toBe(200);
    expect((await call("POST", "/api/demo/evaluate", {})).body.repeated).toBe(true);
    expect(counted).toBe(1);
    expect((await call("POST", "/api/demo/evaluate", { claims: ["Exports chaseLateInvoices."] })).status).toBe(200);
    const refused = await call("POST", "/api/demo/evaluate", { claims: ["Has a README file."] });
    expect(refused.status).toBe(429);
    expect(refused.body.code).toBe("daily_limit_ip");
  });
});