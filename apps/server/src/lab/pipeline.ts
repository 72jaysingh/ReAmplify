import { z } from "zod";
import { composeRecommendation, sha256Hex, type Evidence, type ProblemRecord } from "@reamplify/core";
import { BudgetedModel, buildPrompt, generateStructured, verifyQuote, type ModelPort, type SourceDocument, type WebSearchPort } from "@reamplify/agents";
import type { RawRecord } from "@reamplify/ingest";
import type { ProbeFact } from "@reamplify/probes/run";
import { analyzeRepo, fetchGithubArchive, RepoAccessError, type RepoAnalysis } from "@reamplify/verify";
import { evaluateSubmission, type RepoHandle } from "../evaluate.js";
import type { RepoAccess, Submission } from "../types.js";
import { LAB_COMPETITION, labRound } from "./competition.js";
import { checkRequirements, probeLink, type ProbeFn } from "./requirements.js";
import { judgeSubmission } from "./judge.js";
import { REPO_ROWS, judgedOutcome, repoRowOutcome } from "./decision.js";
import type { RowOutcome } from "./rows.js";
import { runIndependentSearch, type SearchRecord } from "./search.js";
import { labScores, type ClaimStatus, type LabClaim, type LabReport, type LabSubmission } from "./types.js";

export interface PipelineDeps {
  model: ModelPort;
  /** Documented observations from the shared library, the independent evidence base. */
  independentRecords: ProblemRecord[];
  repoProvider?: (url: string) => Promise<RepoHandle>;
  probe?: ProbeFn;
  /** Reads a linked Builder Center article's text by its content id. Returns "" when there is none. */
  linkedArticle?: (contentId: string) => Promise<string>;
  maxModelCalls?: number;
  now?: Date;
  onStage?: (stage: string) => void;
  /** Web search for the independent-confirmation row. Null or absent: that row is left out as our limit. */
  search?: WebSearchPort | null;
  /** A finished search for the same write-up. It is reused instead of spending search credits again. */
  priorSearch?: SearchRecord;
  /** Reads a web page found by search. Defaults to the guarded public fetch. */
  fetchPage?: (url: string) => Promise<RawRecord>;
  /** Facts of the latest site-probe run for the live URL, read at evaluation time. */
  siteFacts?: ProbeFact[];
}

const LABEL =
  "Independent ReAmplify evaluation made by AI from public material. It is not an AWS ranking, not a prediction of results, and not a criticism of the team. A person makes every decision.";

const ClaimsSchema = z.object({
  claims: z.array(z.object({ claim: z.string().min(5).max(300), quote: z.string().min(12).max(600) })).max(12),
  injectionAttempts: z.array(z.string().max(500)).max(10).default([]),
});

/** A model lists concrete, checkable claims the write-up makes about what the app or its code does. A claim whose quote is not verbatim in the text is dropped. */
export async function extractClaims(model: ModelPort, text: string): Promise<{ claims: { claim: string; quote: string }[]; injection: string[] }> {
  if (!text.trim()) return { claims: [], injection: [] };
  const prompt = buildPrompt({
    charter: "You list what a hackathon write-up claims its app or code does, so each claim can be checked against the repository. You never judge the claims.",
    task: "List up to 8 concrete claims about features, integrations or technical behaviour (for example 'Uses Amazon Bedrock to summarise notes' or 'Has automated tests'). Skip opinions, plans and marketing. For each, quote the exact sentence it comes from, character for character.",
    outputDescription: '{"claims":[{"claim":"short checkable statement","quote":"exact sentence from the write-up"}],"injectionAttempts":[]}',
    data: [{ id: "writeup", label: "Submission write-up (untrusted)", text: text.slice(0, 24_000) }],
  });
  const r = await generateStructured(model, { system: prompt.system, user: prompt.user, maxTokens: 1500, temperature: 0 }, ClaimsSchema, 2);
  const seen = new Set<string>();
  const claims = r.value.claims.filter((c) => verifyQuote(c.quote, text).ok && !seen.has(c.claim.toLowerCase()) && seen.add(c.claim.toLowerCase())).slice(0, 8);
  return { claims, injection: r.value.injectionAttempts };
}

function claimStatus(s: string): ClaimStatus {
  if (s === "verified") return "supported";
  if (s === "partially_verified") return "partially_supported";
  if (s === "confirmed_noncompliant") return "contradicted";
  return "unverifiable";
}

/** A stable fingerprint of the repository as read: paths, sizes and content of every file kept. */
export async function repoFingerprint(a: RepoAnalysis): Promise<string> {
  const parts = await Promise.all(a.files.map(async (f) => `${f.path}:${f.size}:${(await sha256Hex(f.content)).slice(0, 16)}`));
  return (await sha256Hex(parts.sort().join("\n"))).slice(0, 32);
}

export interface RepoRead { handle: RepoHandle | null; analysis: RepoAnalysis | null; access: RepoAccess; hash: string | null }

/** Downloads and reads the repository once. The caller must call handle.cleanup(). */
export async function readRepository(url: string | null, provider?: (u: string) => Promise<RepoHandle>, waitsMs: number[] = provider ? [] : [3000, 12000, 30000]): Promise<RepoRead> {
  if (!url) return { handle: null, analysis: null, access: { status: "not_supplied", detail: "No repository link was given." }, hash: null };
  let handle: RepoHandle | null = null;
  try {
    // GitHub answers 403, 429 or a timeout when it is only busy with us. That is waited out, because it says nothing about the team.
    for (let i = 0; ; i++) {
      try { handle = await (provider ?? ((u: string) => fetchGithubArchive(u)))(url); break; }
      catch (e) { if (!(e instanceof RepoAccessError) || e.status !== "unreachable" || i >= waitsMs.length) throw e; await new Promise((r) => setTimeout(r, waitsMs[i])); }
    }
    const analysis = await analyzeRepo(handle.dir);
    return { handle, analysis, access: { status: "read", detail: "Read from the repository files. Nothing in it was run.", method: handle.info ? "github-archive" : "local-folder" }, hash: await repoFingerprint(analysis) };
  } catch (e) {
    await handle?.cleanup().catch(() => undefined);
    const access: RepoAccess = e instanceof RepoAccessError ? { status: e.status, detail: e.message } : { status: "failed", detail: e instanceof Error ? e.message : String(e) };
    return { handle: null, analysis: null, access, hash: null };
  }
}

/** Facts ReAmplify observed itself, written as a citable source. Not self-reported: the team did not write it. */
async function observationSource(s: LabSubmission, repo: RepoRead, checks: Awaited<ReturnType<typeof checkRequirements>>["checks"], now: Date, siteFacts: ProbeFact[] = []): Promise<SourceDocument> {
  const a = repo.analysis;
  const lines = [
    `Observations recorded by ReAmplify on ${now.toISOString().slice(0, 10)} about the submission "${s.title}". These were checked by ReAmplify, not written by the team.`,
    ...checks.map((c) => `Requirement "${c.label}": ${c.status.replace("_", " ")}. ${c.detail}`),
  ];
  if (a) {
    lines.push(
      `Repository: ${a.fileCount} files read, ${a.testFileCount} test files, continuous integration configuration ${a.hasCi ? "present" : "not found"}, README ${a.hasReadme ? "present" : "not found"}.`,
      `Languages by file count: ${Object.entries(a.languages).map(([k, v]) => `${k} ${v}`).join(", ") || "none detected"}.`,
      `Top-level entries: ${a.topLevel.slice(0, 30).join(", ")}.`,
    );
    if (a.placeholderSignals.length) lines.push(`Placeholder signals: ${a.placeholderSignals.map((p) => `${p.description} (${p.count})`).join("; ")}.`);
    const readme = a.files.find((f) => /^readme(\.[a-z]+)?$/i.test(f.path));
    if (readme) lines.push(`README excerpt (first ${README_CHARS} characters, as written by the team):\n${readme.content.slice(0, README_CHARS)}`);
  } else lines.push(`Repository: not read (${repo.access.status}). ${repo.access.detail}`);
  const backend = siteFacts.find((f) => f.id === "backend");
  if (backend && backend.status !== "unknown") lines.push(`Runtime backend calls: ${backend.value}.`);
  const text = lines.join("\n");
  const hash = await sha256Hex(text);
  return {
    id: `obs_${hash.slice(0, 12)}`,
    name: `ReAmplify observations: ${s.title}`,
    ...(s.githubUrl ? { url: s.githubUrl } : {}),
    text,
    selfReported: false,
    provenance: { sourceId: `lab-observation:${s.id}`, sourceName: "ReAmplify Live Lab observations", sourceUrl: s.projectUrl, accessMethod: "public-fetch", retrievedAt: now.toISOString(), contentHash: hash, licenseNote: "Recorded by ReAmplify from public material." },
  };
}

/** Every source an evidence item cites, once, with where it came from and when it was read. */
function provenanceFrom(evidence: Evidence[]): LabReport["provenance"] {
  const byId = new Map<string, LabReport["provenance"][number]>();
  for (const e of evidence) for (const p of e.provenance) if (!byId.has(p.sourceId)) byId.set(p.sourceId, { id: p.sourceId, name: p.sourceName, ...(p.sourceUrl ? { url: p.sourceUrl } : {}), accessMethod: p.accessMethod, retrievedAt: p.retrievedAt, contentHash: p.contentHash, selfReported: Boolean(e.selfReported) });
  return [...byId.values()];
}

/** Size of the README excerpt in ReAmplify's observations. The judging step reads the README itself as its own source. */
const README_CHARS = 1500;

const ARTICLE_LINK = /https?:\/\/builder\.aws\.com\/content\/([A-Za-z0-9]+)/;

/**
 * Evaluates one competition submission with the existing Evaluator engine. The repository is read once, here, and handed to the engine,
 * so nothing is downloaded twice. Returns the report and the repository fingerprint used for the cache key.
 */
export async function runLabEvaluation(deps: PipelineDeps, s: LabSubmission, repo: RepoRead): Promise<LabReport> {
  const now = deps.now ?? new Date();
  const stage = (x: string) => deps.onStage?.(x);
  const model = new BudgetedModel(deps.model, { maxCalls: deps.maxModelCalls ?? 60 });
  const limits = [
    "Video content is not analysed; only the presence and host of a video link are checked.",
    "The live app is checked for reachability only. It is not used, rendered or tested.",
    "Repository code is read, never run, so a code claim can be partially supported at best.",
    "The demo video row is paused for every entry for now, so it is left out of every score.",
    "Rows are ReAmplify's own, not AWS's criteria. Weights are relative points, normalised to 100.",
  ];

  stage("Reading the linked article");
  const articleId = s.description.match(ARTICLE_LINK)?.[1];
  const linkedArticle = articleId && deps.linkedArticle ? await deps.linkedArticle(articleId).catch(() => "") : "";

  stage("Checking the requirements");
  const req = await checkRequirements({ submission: s, repoAccess: repo.access, analysis: repo.analysis, linkedArticle, model, probe: deps.probe ?? ((u) => probeLink(u)) });

  stage("Listing the write-up's claims");
  const writeup = linkedArticle.trim().length > s.description.trim().length ? `${s.description}\n\n${linkedArticle}` : s.description;
  const extracted = await extractClaims(model, writeup).catch(() => ({ claims: [], injection: [] as string[] }));

  stage("Checking the code against the claims");
  const observation = await observationSource(s, repo, req.checks, now, deps.siteFacts);
  // The engine reads the artifacts, checks the technology and the claims against the code. The write-up is given by link here, so the
  // engine's problem-research agents are not started: scoring is done below, criterion by criterion (judge.ts).
  const submission: Submission = {
    id: `lab_${s.id}`,
    roundId: "round_ayi_gate1",
    createdAt: now.toISOString(),
    team: s.authorName,
    artifacts: [
      { type: "proposed_solution", name: "Project write-up on Builder Center", url: s.projectUrl },
      ...(s.githubUrl ? [{ type: "github_repository" as const, name: "Repository", url: s.githubUrl }] : []),
      ...(s.liveUrl ? [{ type: "deployed_application_url" as const, name: "Live app", url: s.liveUrl }] : []),
      ...(s.videoUrl ? [{ type: "demo_video" as const, name: "Demo video", url: s.videoUrl }] : []),
    ],
    claims: extracted.claims.map((c) => c.claim),
  };
  const handle = repo.handle;
  const { evaluation } = await evaluateSubmission(
    {
      model,
      independentRecords: [],
      // the repository already read above, handed over without a second download; the caller cleans it up
      ...(handle ? { repoProvider: async () => ({ dir: handle.dir, cleanup: async () => undefined, ...(handle.info ? { info: handle.info } : {}) }) } : { repoProvider: async () => { throw new RepoAccessError(repo.access.status === "read" ? "unreachable" : (repo.access.status as "not_found_or_private"), repo.access.detail); } }),
      now,
    },
    labRound(),
    submission,
  );
  const quoteOf = new Map(extracted.claims.map((c) => [c.claim, c.quote]));
  // a claim whose check itself failed is our failure, not a finding about the code: it is neither shown nor given to the judge
  const claims: LabClaim[] = evaluation.implementation.filter((f) => !f.checkFailed).map((f) => ({
    claim: f.claim ?? f.feature,
    quote: quoteOf.get(f.claim ?? f.feature) ?? "",
    status: claimStatus(f.status),
    detail: f.detail,
    filesExamined: f.filesExamined ?? [],
  }));

  stage("Scoring the rows");
  const rubric = labRound().rubric;
  const readme = repo.analysis?.files.find((x) => /^readme(\.[a-z]+)?$/i.test(x.path));
  const claimText = claims.length ? `\nClaims from the write-up checked against the repository's files:\n${claims.map((c) => `- "${c.claim}": ${c.status.replace("_", " ")}. ${c.detail}`).join("\n")}` : "";
  const at = now.toISOString();
  const judged = await judgeSubmission({
    model, rubric, title: s.title,
    library: deps.independentRecords,
    sources: [
      { id: "writeup", name: `Project write-up by ${s.authorName}`, url: s.projectUrl, text: writeup, selfReported: true, accessMethod: "official-api", retrievedAt: at },
      ...(readme ? [{ id: "readme", name: `README in ${s.githubUrl}`, ...(s.githubUrl ? { url: s.githubUrl } : {}), text: readme.content, selfReported: true, accessMethod: "public-fetch" as const, retrievedAt: at }] : []),
      { id: "observations", name: "ReAmplify observations", url: s.projectUrl, text: observation.text + claimText, selfReported: false, accessMethod: "public-fetch", retrievedAt: at },
    ],
  });
  stage("Searching for independent confirmation of the problem");
  const own = [new URL(s.projectUrl).hostname, "builder.aws.com", ...(s.githubUrl ? [s.githubUrl] : []), ...(s.liveUrl ? [s.liveUrl] : [])];
  const search: SearchRecord = deps.priorSearch && deps.priorSearch.status !== "failed" ? deps.priorSearch : await runIndependentSearch({ model, search: deps.search ?? null, ...(deps.fetchPage ? { fetchPage: deps.fetchPage } : {}), title: s.title, writeup, own, now }).catch((e: unknown): SearchRecord => (
    { status: "failed", queries: [], sources: [], supportingGroups: 0, contradictingGroups: 0, injectionAttempts: [], warnings: [`The search for outside confirmation failed: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`] }));
  const resultOf = new Map(judged.scores.criteria.map((c) => [c.criterionId, c]));
  const judgedRows: Record<string, RowOutcome> = {};
  for (const c of rubric.criteria) {
    judgedRows[c.id] = (REPO_ROWS as readonly string[]).includes(c.id)
      ? repoRowOutcome(evaluation.repoAccess, resultOf.get(c.id), c.id, judged.failed, judged.assessorFailed)
      : judgedOutcome(resultOf.get(c.id), c.id, judged.failed, judged.assessorFailed);
  }
  const recommendation = composeRecommendation({ artifacts: evaluation.artifacts, rubric: judged.scores, technology: evaluation.technology, implementation: evaluation.implementation });

  stage("Writing the report");
  const criterionOf = new Map(judged.assessments.flatMap((a) => a.evidenceIds.map((id) => [id, a.criterionId] as const)));
  return {
    label: LABEL,
    rubric: { id: rubric.id, version: rubric.version, official: rubric.officialCriteria, notes: rubric.notes ?? LAB_COMPETITION.officialNote },
    scores: labScores(judged.scores),
    assessments: judged.assessments,
    requirements: req.checks,
    claims,
    recommendation,
    repoAccess: evaluation.repoAccess,
    repo: evaluation.repo,
    technology: evaluation.technology,
    provenance: provenanceFrom(judged.evidence),
    evidence: judged.evidence.map((e) => ({ evidence: e, criterionId: criterionOf.get(e.id) ?? null, countsAsEvidence: true })),
    injectionAttempts: [...judged.injection.map((x) => ({ where: "evidence gathering", text: x })), ...search.injectionAttempts.map((x) => ({ where: "independent search", text: x })), ...req.injection.map((x) => ({ where: "article topic reading", text: x })), ...extracted.injection.map((x) => ({ where: "claim listing", text: x }))],
    modelsUsed: judged.modelsUsed,
    warnings: [...evaluation.warnings, ...judged.warnings, ...search.warnings].filter((w) => !/live testing is not built|video verification is not built|No text artifact allowed/.test(w)),
    limits,
    usage: { modelCalls: model.calls, inputTokens: model.inputTokens, outputTokens: model.outputTokens },
    rows: { judged: judgedRows, search, repoAccessStatus: evaluation.repoAccess.status },
  };
}
