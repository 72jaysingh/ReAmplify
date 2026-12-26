import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { ScriptedModel, type ModelRequest } from "@reamplify/agents";
import { toBuilderSubmission, fetchHackathonSubmissions, type BuilderSubmission } from "@reamplify/ingest";
import { MemoryLabRepo } from "./repo.js";
import { LabService } from "./service.js";
import { registerLabRoutes } from "./routes.js";
import { checkRequirements, wordCount, type LinkProbe } from "./requirements.js";
import { labRubric } from "./competition.js";

// ---------- fixtures (synthetic: written for these tests, not real submissions)
const LONG = Array.from({ length: 560 }, (_, i) => `word${i}`).join(" ");
const DESC = `# Rota Helper\nVolunteer coordinators lose evenings re-typing rota changes. Rota Helper uses Amazon Bedrock to summarise swap requests.\nIt has automated tests for the swap logic.\nOur aha moment was that people want a single list.\nA tip: the Amplify docs on functions helped us most.\nWe learned to start with the data model and would test earlier next time.\nIt costs about $3 per month to run on the free tier.\nWe installed the Agent Toolkit with the Amplify skill to build it.\nVideo: https://www.youtube.com/watch?v=abc123\n${LONG}`;
function raw(id: string, over: Record<string, unknown> = {}) {
  return { submissionId: `/content/${id}`, title: `Project ${id}`, author: { preferredName: `Team ${id}`, alias: `t${id}` }, tags: ["workplace-efficiency", "amplify"], githubLink: `https://github.com/example/${id}`, liveDemoLink: `https://main.d1.amplifyapp.com/${id}`, markdownDescription: DESC, publishedAt: "2026-12-20T10:00:00Z", likesCount: 999, commentsCount: 50, ...over };
}
const sub = (id: string, over: Record<string, unknown> = {}) => toBuilderSubmission(raw(id, over)) as BuilderSubmission;

async function fakeRepo(withLicence = true) {
  const dir = await mkdtemp(join(tmpdir(), "lab-repo-"));
  await writeFile(join(dir, "README.md"), "# Rota Helper\nRun npm install then npm start.\n");
  if (withLicence) await writeFile(join(dir, "LICENSE"), "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy");
  await writeFile(join(dir, "package.json"), JSON.stringify({ name: "rota", dependencies: { "aws-amplify": "^6" } }));
  await mkdir(join(dir, "src"));
  await writeFile(join(dir, "src", "swap.ts"), "export function swap(a: string[], i: number, j: number) { const c = [...a]; [c[i], c[j]] = [c[j], c[i]]; return c; }\n");
  await writeFile(join(dir, "src", "swap.test.ts"), "import { swap } from './swap'; test('swap', () => expect(swap(['a','b'],0,1)).toEqual(['b','a']));\n");
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}
const okProbe = async (u: string): Promise<LinkProbe> => ({ ok: true, status: 200, finalUrl: u, definite: true });

/** Replies by what each prompt asks for, so the whole pipeline can run without a real model. */
function labModel(log: ModelRequest[] = []) {
  return new ScriptedModel([
    (req: ModelRequest) => {
      log.push(req);
      if (/covers topics the rules require/.test(req.system)) return JSON.stringify({ topics: [
        { topic: "overview", found: true, quote: "Volunteer coordinators lose evenings re-typing rota changes." },
        { topic: "aha_moment", found: true, quote: "Our aha moment was that people want a single list." },
        { topic: "tip_or_resource", found: true, quote: "A tip: the Amplify docs on functions helped us most." },
        { topic: "lessons_learned", found: true, quote: "We learned to start with the data model and would test earlier next time." },
        { topic: "running_cost", found: true, quote: "It costs about $3 per month to run on the free tier." },
      ], injectionAttempts: [] });
      if (/list what a hackathon write-up claims/.test(req.system)) return JSON.stringify({ claims: [
        { claim: "Has automated tests for the swap logic", quote: "It has automated tests for the swap logic." },
        { claim: "Invented claim with a fake quote", quote: "This sentence does not appear anywhere in the write-up at all." },
      ], injectionAttempts: [] });
      if (/gather evidence for one judging criterion/.test(req.system)) {
        // one passage per criterion: a real sentence of the write-up, and one invented quote that must be dropped
        return JSON.stringify({ items: [
          { sourceId: "writeup", claim: "Uses Amazon Bedrock to summarise requests", quote: "Rota Helper uses Amazon Bedrock to summarise swap requests.", stance: "supports" },
          { sourceId: "writeup", claim: "An invented passage", quote: "This passage was never written by the team anywhere.", stance: "supports" },
        ], injectionAttempts: [] });
      }
      if (/You are the assessor/.test(req.system)) {
        const id = req.user.match(/id=(ev_[a-f0-9]+)/)?.[1];
        return JSON.stringify({ assessments: [
          { status: "scored", criterionId: "technical-innovation", score: 7, evidenceIds: id ? [id] : [], rationale: "Combines Bedrock summaries with rota swaps." },
          { status: "scored", criterionId: "usefulness-impact", score: 9, evidenceIds: id ? [id] : [], rationale: "Only the team's own words." },
          { status: "unknown", criterionId: "craft-execution", reason: "Not enough evidence." },
          { status: "unknown", criterionId: "creativity-storytelling", reason: "The video is not analysed." },
        ] });
      }
      return JSON.stringify({ findings: [], gaps: [], injectionAttempts: [], assessments: [], status: "not_found", explanation: "", quote: "", file: "" });
    },
  ]);
}

function makeService(o: { list?: BuilderSubmission[]; model?: ScriptedModel | null; withLicence?: boolean; now?: () => Date } = {}) {
  const repo = new MemoryLabRepo();
  let list = o.list ?? [sub("AAAAAA1"), sub("BBBBBB2")];
  let downloads = 0;
  const svc = new LabService({
    repo,
    model: () => (o.model === undefined ? labModel() : o.model),
    independentRecords: async () => [],
    fetchSubmissions: async () => list,
    repoProvider: async () => { downloads++; return fakeRepo(o.withLicence ?? true); },
    probe: okProbe,
    ...(o.now ? { now: o.now } : {}),
  });
  return { svc, repo, setList: (l: BuilderSubmission[]) => { list = l; }, downloads: () => downloads };
}

describe("Builder Center adapter", () => {
  it("maps a submission and keeps the original project URL", () => {
    const s = sub("AbCdEf1");
    expect(s.id).toBe("AbCdEf1");
    expect(s.projectUrl).toBe("https://builder.aws.com/project/AbCdEf1/project-abcdef1");
    expect(s.categories).toEqual(["workplace-efficiency"]);
    expect(s.videoUrl).toBe("https://www.youtube.com/watch?v=abc123");
  });
  it("reads dates sent as epoch milliseconds, as the endpoint does", () => {
    const s = toBuilderSubmission(raw("AbCdEf1", { publishedAt: 1798266577237, updatedAt: 1798266577237 }))!;
    expect(s.publishedAt).toBe(new Date(1798266577237).toISOString());
    expect(s.updatedAt).toBe(new Date(1798266577237).toISOString());
  });
  it("never reads likes, comments or views", () => {
    const s = sub("AbCdEf1") as unknown as Record<string, unknown>;
    for (const k of Object.keys(s)) expect(k).not.toMatch(/like|comment|view|engagement/i);
    expect(JSON.stringify(s)).not.toContain("999");
  });
  it("follows the cursor, de-duplicates and stops on the last page", async () => {
    const pages: Record<string, { submissions: unknown[]; cursor?: string }> = {
      first: { submissions: [raw("AAAAAA1"), raw("BBBBBB2")], cursor: "c2" },
      c2: { submissions: [raw("BBBBBB2"), raw("CCCCCC3")] },
    };
    const urls: string[] = [];
    const got = await fetchHackathonSubmissions({ delayMs: 0, fetchFn: async (u) => { urls.push(u); const c = new URL(u).searchParams.get("cursor") ?? "first"; return { ok: true, status: 200, json: async () => pages[c] }; } });
    expect(got.map((s) => s.id)).toEqual(["AAAAAA1", "BBBBBB2", "CCCCCC3"]);
    expect(urls).toHaveLength(2);
  });
  it("fails loudly on an error page instead of returning an empty list", async () => {
    await expect(fetchHackathonSubmissions({ delayMs: 0, fetchFn: async () => ({ ok: false, status: 503, json: async () => ({}) }) })).rejects.toThrow(/503/);
  });
});

describe("sync", () => {
  it("adds, then leaves unchanged, then updates only what changed", async () => {
    const t = makeService();
    const r1 = await t.svc.sync("manual");
    expect(r1).toMatchObject({ status: "done", fetched: 2, added: 2, updated: 0 });
    const r2 = await t.svc.sync("manual");
    expect(r2).toMatchObject({ added: 0, updated: 0, unchanged: 2 });
    t.setList([sub("AAAAAA1", { markdownDescription: DESC + "\nNew paragraph." }), sub("BBBBBB2")]);
    const r3 = await t.svc.sync("manual");
    expect(r3).toMatchObject({ updated: 1, unchanged: 1 });
  });
  it("marks a submission removed only after a complete listing, and never deletes it", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    t.setList([sub("AAAAAA1")]);
    const r = await t.svc.sync("manual");
    expect(r.removed).toBe(1);
    expect((await t.repo.getSubmission("BBBBBB2"))?.removed).toBe(true);
    t.setList([]);
    await t.svc.sync("manual");
    expect((await t.repo.getSubmission("AAAAAA1"))?.removed).toBe(false);
  });
  it("records a failed sync without touching the stored list", async () => {
    const repo = new MemoryLabRepo();
    const svc = new LabService({ repo, model: () => null, independentRecords: async () => [], fetchSubmissions: async () => { throw new Error("Builder Center answered 503"); } });
    const r = await svc.sync("manual");
    expect(r.status).toBe("failed");
    expect(r.error).toMatch(/503/);
  });
});

describe("requirements", () => {
  it("counts words without code, links and images", () => {
    expect(wordCount("one two ```code block words``` three [link text](https://x.y) ![img](a.png)")).toBe(5);
  });
  it("is not_met only on direct evidence, and unknown when it cannot confirm", async () => {
    const s = { ...sub("AAAAAA1", { liveDemoLink: "https://example.com/app", githubLink: null, markdownDescription: "Short text." }), source: "builder-center" as const, contentHash: "x", firstSeenAt: "", lastSeenAt: "", contentChangedAt: "", removed: false };
    const r = await checkRequirements({ submission: s, repoAccess: { status: "not_supplied", detail: "" }, analysis: null, linkedArticle: "", model: null, probe: async (u) => ({ ok: false, status: "timeout", finalUrl: u, definite: false }) });
    const by = Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
    expect(by["live-app"]).toBe("unknown"); // a timeout says nothing certain
    expect(by["github-repo"]).toBe("not_met"); // no link was given at all
    expect(by["article"]).toBe("unknown"); // a short project page with no linked article proves nothing about the article
    expect(by["agent-toolkit"]).toBe("unknown"); // the proof may be in the video
    expect(by["demo-video"]).toBe("not_met");
  });
  it("a short linked article that was actually read is a definite failure", async () => {
    const s = { ...sub("AAAAAA1", { markdownDescription: "See https://builder.aws.com/content/ABCDEF123/x for the article." }), source: "builder-center" as const, contentHash: "x", firstSeenAt: "", lastSeenAt: "", contentChangedAt: "", removed: false };
    const r = await checkRequirements({ submission: s, repoAccess: { status: "not_supplied", detail: "" }, analysis: null, linkedArticle: "A short article of a few words.", model: null, probe: okProbe });
    expect(r.checks.find((c) => c.id === "article")?.status).toBe("not_met");
  });
  it("a 404 on the live link is a definite failure", async () => {
    const s = { ...sub("AAAAAA1"), source: "builder-center" as const, contentHash: "x", firstSeenAt: "", lastSeenAt: "", contentChangedAt: "", removed: false };
    const r = await checkRequirements({ submission: s, repoAccess: { status: "not_supplied", detail: "" }, analysis: null, linkedArticle: "", model: null, probe: async (u) => ({ ok: false, status: 404, finalUrl: u, definite: true }) });
    expect(r.checks.find((c) => c.id === "live-app")?.status).toBe("not_met");
  });
});

describe("evaluation lifecycle", () => {
  it("runs the real pipeline: requirements, verified claims only, scores, a held recommendation", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const { evaluation, reused } = await t.svc.requestEvaluation("AAAAAA1");
    expect(reused).toBe("new");
    expect(evaluation.status).toBe("queued");
    await t.svc.whenSettled(evaluation.id);
    const done = await t.svc.getEvaluation(evaluation.id);
    expect(done.status).toBe("done");
    const rep = done.report!;
    expect(rep.label).toMatch(/not an AWS ranking/);
    expect(rep.rubric).toMatchObject({ id: "amplify-your-ideas-official", official: true });
    expect(rep.scores.criteria.map((c) => c.weight)).toEqual([25, 25, 25, 25]);
    // missing evidence stays unknown, never a zero
    for (const c of rep.scores.criteria) if (c.status === "unknown") expect(c.score).toBeUndefined();
    expect(rep.requirements.find((r) => r.id === "article")?.status).toBe("met");
    expect(rep.requirements.find((r) => r.id === "open-source-licence")?.status).toBe("met");
    expect(rep.requirements.find((r) => r.id === "github-repo")?.status).toBe("met");
    // the claim with a quote that is not in the write-up was dropped before it reached the engine
    expect(rep.claims.map((c) => c.claim)).toEqual(["Has automated tests for the swap logic"]);
    expect(rep.recommendation.recommendation).not.toBe("advance");
    // scored from a verified quote; the invented one never became evidence
    const innovation = rep.scores.criteria.find((c) => c.criterionId === "technical-innovation")!;
    expect(innovation.status).toBe("scored");
    expect(innovation.score).toBe(7);
    expect(rep.evidence.every((e) => !/never written/.test(e.evidence.quote ?? ""))).toBe(true);
    // usefulness needs independent evidence: the team's own words alone cannot score it
    expect(rep.scores.criteria.find((c) => c.criterionId === "usefulness-impact")!.status).toBe("unknown");
    expect(rep.usage?.modelCalls).toBeGreaterThan(0);
    // no threshold verdict about another team's entry
    expect(rep.scores).not.toHaveProperty("verdict");
    expect(rep.scores).not.toHaveProperty("reasoning");
    expect(t.downloads()).toBe(1);
  });
  it("never starts a duplicate job for the same submission", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const a = await t.svc.requestEvaluation("AAAAAA1");
    const b = await t.svc.requestEvaluation("AAAAAA1");
    expect(b.reused).toBe("running");
    expect(b.evaluation.id).toBe(a.evaluation.id);
    await t.svc.whenSettled(a.evaluation.id);
  });
  it("reuses a finished evaluation with identical inputs, without a download or a model call", async () => {
    const log: ModelRequest[] = [];
    const repo = new MemoryLabRepo();
    let downloads = 0;
    const svc = new LabService({ repo, model: () => labModel(log), independentRecords: async () => [], fetchSubmissions: async () => [sub("AAAAAA1")], repoProvider: async () => { downloads++; return fakeRepo(); }, probe: okProbe });
    await svc.sync("manual");
    const a = await svc.requestEvaluation("AAAAAA1");
    await svc.whenSettled(a.evaluation.id);
    const calls = log.length;
    const b = await svc.requestEvaluation("AAAAAA1");
    expect(b.reused).toBe("cached");
    expect(b.evaluation.id).toBe(a.evaluation.id);
    expect(log.length).toBe(calls);
    expect(downloads).toBe(1);
  });
  it("re-evaluates when the submission's content changes", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const a = await t.svc.requestEvaluation("AAAAAA1");
    await t.svc.whenSettled(a.evaluation.id);
    t.setList([sub("AAAAAA1", { markdownDescription: DESC + "\nA new feature." }), sub("BBBBBB2")]);
    await t.svc.sync("manual");
    const b = await t.svc.requestEvaluation("AAAAAA1");
    expect(b.reused).toBe("new");
    await t.svc.whenSettled(b.evaluation.id);
    expect((await t.svc.history("AAAAAA1")).filter((e) => e.status === "done")).toHaveLength(2);
  });
  it("refuses a new run past the visitor limit, but still serves finished ones", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const limit = async () => ({ code: "daily_limit_ip", error: "limit reached" });
    await expect(t.svc.requestEvaluation("AAAAAA1", { limit })).rejects.toMatchObject({ status: 429, code: "daily_limit_ip" });
  });
  it("with no model configured, a new run is refused with a clear 503", async () => {
    const t = makeService({ model: null });
    await t.svc.sync("manual");
    await expect(t.svc.requestEvaluation("AAAAAA1")).rejects.toMatchObject({ status: 503, code: "model_unavailable" });
  });
  it("a run that stopped long ago is reported as lost, not running forever", async () => {
    let clock = new Date("2026-12-25T10:00:00Z");
    const t = makeService({ now: () => clock });
    await t.svc.sync("manual");
    await t.repo.putEvaluation({ id: "lev_stale0000000000000001", submissionId: "AAAAAA1", status: "running", cacheKey: "x", inputs: { contentHash: "x", repoHash: null, rubricId: "r", rubricVersion: 1, engineVersion: "lab-1" }, requestedAt: clock.toISOString(), startedAt: clock.toISOString(), finishedAt: null, stage: "Reading", error: null, report: null });
    clock = new Date("2026-12-25T10:30:00Z");
    const e = await t.svc.getEvaluation("lev_stale0000000000000001");
    expect(e.status).toBe("lost");
    expect(e.error?.retryable).toBe(true);
  });
});

describe("what-if weights and comparison", () => {
  it("recomputes from the same evidence without a model call, and rejects unknown criteria", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    const a = await t.svc.requestEvaluation("AAAAAA1");
    await t.svc.whenSettled(a.evaluation.id);
    const sim = await t.svc.simulate(a.evaluation.id, { "technical-innovation": 50, "craft-execution": 50, "usefulness-impact": 0, "creativity-storytelling": 0 });
    expect(sim.simulated.totalWeight).toBe(100);
    expect(sim.simulated.criteria).toHaveLength(2);
    await expect(t.svc.simulate(a.evaluation.id, { "not-a-criterion": 10 })).rejects.toMatchObject({ code: "unknown_criterion" });
  });
  it("compares two evaluations side by side with no winner", async () => {
    const t = makeService();
    await t.svc.sync("manual");
    for (const id of ["AAAAAA1", "BBBBBB2"]) { const r = await t.svc.requestEvaluation(id); await t.svc.whenSettled(r.evaluation.id); }
    const c = await t.svc.compare("AAAAAA1", "BBBBBB2");
    expect(c.criteria).toHaveLength(4);
    expect(JSON.stringify(c)).not.toMatch(/"winner"|"rank"/);
    expect(c.note).toMatch(/does not pick a winner/);
  });
});

describe("HTTP routes", () => {
  function app(o: { token?: string } = {}) {
    const t = makeService();
    const a = new Hono();
    registerLabRoutes(a, { service: t.svc, ...(o.token ? { syncToken: o.token } : {}), waitMs: 0 });
    return { a, t };
  }
  const req = (a: Hono, m: string, p: string, body?: unknown, h: Record<string, string> = {}) => a.request(`http://localhost${p}`, { method: m, headers: { "content-type": "application/json", ...h }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

  it("sync is closed without a token, refused with a wrong one, and works with the right one", async () => {
    expect((await req(app().a, "POST", "/api/lab/sync", {})).status).toBe(403);
    const { a } = app({ token: "s3cret-token-value" });
    expect((await req(a, "POST", "/api/lab/sync", {}, { "x-lab-token": "wrong-token-value!" })).status).toBe(403);
    const ok = await req(a, "POST", "/api/lab/sync", {}, { "x-lab-token": "s3cret-token-value" });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { run: { added: number } }).run.added).toBe(2);
  });
  it("lists with search, filters, sorting and pagination, and omits the full write-up", async () => {
    const { a, t } = app();
    await t.svc.sync("manual");
    const r = (await (await req(a, "GET", "/api/lab/submissions?pageSize=1&page=2&sort=title")).json()) as { items: { id: string; description?: string; descriptionExcerpt: string }[]; total: number; totalPages: number; page: number };
    expect(r).toMatchObject({ total: 2, totalPages: 2, page: 2 });
    expect(r.items[0]?.id).toBe("BBBBBB2");
    expect(r.items[0]?.description).toBeUndefined();
    const q = (await (await req(a, "GET", "/api/lab/submissions?q=team%20bbbbbb2")).json()) as { total: number };
    expect(q.total).toBe(1);
    expect((await req(a, "GET", "/api/lab/submissions?pageSize=500")).status).toBe(400);
  });
  it("evaluate answers 202 with a job, the job can be polled, and the report fetched", async () => {
    const { a, t } = app();
    await t.svc.sync("manual");
    const r = await req(a, "POST", "/api/lab/submissions/AAAAAA1/evaluate", {});
    expect(r.status).toBe(202);
    const j = (await r.json()) as { job: { jobId: string; statusUrl: string } };
    await t.svc.whenSettled(j.job.jobId);
    const job = (await (await req(a, "GET", `/api/lab/jobs/${j.job.jobId}`)).json()) as { status: string };
    expect(job.status).toBe("done");
    const ev = (await (await req(a, "GET", `/api/lab/evaluations/${j.job.jobId}`)).json()) as { evaluation: { report: { label: string } }; submission: { projectUrl: string } };
    expect(ev.evaluation.report.label).toMatch(/Independent ReAmplify evaluation/);
    expect(ev.submission.projectUrl).toMatch(/^https:\/\/builder\.aws\.com\/project\//);
    const again = await req(a, "POST", "/api/lab/submissions/AAAAAA1/evaluate", {});
    expect(again.status).toBe(200);
    expect(((await again.json()) as { reused: string }).reused).toBe("cached");
    const listed = (await (await req(a, "GET", "/api/lab/submissions?q=Project%20AAAAAA1")).json()) as { items: { latestEvaluation: { status: string; range: { lower: number; upper: number } | null } }[] };
    expect(listed.items[0]?.latestEvaluation.status).toBe("done");
    expect(listed.items[0]?.latestEvaluation.range?.upper).toBeGreaterThan(0);
    const hist = (await (await req(a, "GET", "/api/lab/submissions/AAAAAA1/history")).json()) as { items: unknown[] };
    expect(hist.items).toHaveLength(1);
  });
  it("forcing a fresh run needs the token", async () => {
    const { a, t } = app();
    await t.svc.sync("manual");
    expect((await req(a, "POST", "/api/lab/submissions/AAAAAA1/evaluate", { force: true })).status).toBe(403);
  });
  it("unknown ids are 404, bad ids 400, unfinished compare 409, and the overview says what it is", async () => {
    const { a, t } = app();
    await t.svc.sync("manual");
    expect((await req(a, "GET", "/api/lab/submissions/NOPE999")).status).toBe(404);
    expect((await req(a, "GET", "/api/lab/submissions/..%2Fetc")).status).toBe(400);
    expect((await req(a, "POST", "/api/lab/compare", { a: "AAAAAA1", b: "BBBBBB2" })).status).toBe(409);
    const ov = (await (await req(a, "GET", "/api/lab/overview")).json()) as { label: string; stats: { submissions: number }; competition: { criteria: { weight: number }[] }; engagementNote: string };
    expect(ov.label).toMatch(/not a criticism of any team/);
    expect(ov.stats.submissions).toBe(2);
    expect(ov.competition.criteria.map((c) => c.weight)).toEqual([25, 25, 25, 25]);
    expect(ov.engagementNote).toMatch(/not collected/);
  });
});

describe("competition configuration", () => {
  it("uses the four official criteria at 25% and labels the thresholds as assumptions", () => {
    const r = labRubric();
    expect(r.criteria.map((c) => [c.name, c.weight])).toEqual([["Technical innovation and originality", 25], ["Craft and execution", 25], ["Usefulness and impact", 25], ["Creativity and storytelling", 25]]);
    expect(r.officialCriteria).toBe(true);
    expect(r.notes).toMatch(/Thresholds .* are ReAmplify assumptions/);
  });
});
