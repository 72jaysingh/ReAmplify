import {
  assessArtifacts,
  checkTechCompliance,
  composeRecommendation,
  evaluateRubric,
  openDecisionRecord,
  sha256Hex,
  ProblemRecordSchema,
  type ArtifactType,
  type ProblemRecord,
  type TechEvidence,
} from "@reamplify/core";
import { investigateProblem, type ModelPort, type SourceDocument } from "@reamplify/agents";
import { Corpus } from "@reamplify/ingest";
import { RepoAccessError, analyzeRepo, checkClaims, detectTechnology, fetchGithubArchive, techSpecByName, type ArchiveInfo, type RepoAnalysis, type TechSpec } from "@reamplify/verify";
import type { Evaluation, RepoAccess, RepoSummary, Round, Submission, TechnologyReport } from "./types.js";
import type { DecisionRecord } from "@reamplify/core";

export interface RepoHandle {
  dir: string;
  cleanup: () => Promise<void>;
  info?: ArchiveInfo;
}

export interface EvaluateDeps {
  model: ModelPort;
  /** The organisation's imported records. These are the INDEPENDENT evidence base. */
  independentRecords: ProblemRecord[];
  repoProvider?: (url: string) => Promise<RepoHandle>;
  customTech?: TechSpec[];
  /** Extra citable texts, such as observations ReAmplify itself made (repository facts, link checks). Never self-reported. */
  extraSources?: SourceDocument[];
  now?: Date;
}

const STATEMENT_PRIORITY: ArtifactType[] = ["problem_statement", "proposed_solution", "application_form", "pitch_deck", "technical_documentation"];
const TEXT_ARTIFACTS = new Set<ArtifactType>(["problem_statement", "proposed_solution", "application_form", "pitch_deck", "technical_documentation"]);

function present(submission: Submission): ArtifactType[] {
  return [...new Set(submission.artifacts.filter((a) => (a.text && a.text.trim()) || (a.url && a.url.trim())).map((a) => a.type))];
}

/**
 * Evaluates one submission for one round.
 * - Only artifacts the round requires or permits are read.
 * - The participant's own documents are self-reported evidence. Independent evidence comes from the organisation's imports and fetched pages.
 * - Code is read, never run. Static reading yields at most "partially verified".
 * - The output is a recommendation. A person records the decision.
 */
export async function evaluateSubmission(deps: EvaluateDeps, round: Round, submission: Submission): Promise<{ evaluation: Evaluation; decision: DecisionRecord }> {
  const now = deps.now ?? new Date();
  const warnings: string[] = [];

  const artifacts = assessArtifacts(round, { present: present(submission) });
  const allowed = new Set(artifacts.filter((a) => a.applicability !== "not_applicable").map((a) => a.artifact));
  const notAnalysed = artifacts
    .filter((a) => a.outcome === "ignored_not_permitted")
    .map((a) => ({ type: a.artifact, reason: a.note }));
  if (submission.artifacts.some((a) => a.type === "demo_video" && allowed.has("demo_video"))) {
    warnings.push("A demo video is present but video verification is not built yet. It was not analysed.");
  }
  if (submission.artifacts.some((a) => a.type === "deployed_application_url" && allowed.has("deployed_application_url"))) {
    warnings.push("A deployed application URL is present but live testing is not built yet. It was not tested.");
  }

  // Self-reported sources: the submission's own permitted text artifacts.
  const textArtifacts = submission.artifacts.filter((a) => TEXT_ARTIFACTS.has(a.type) && a.text?.trim() && allowed.has(a.type));
  const selfSources: SourceDocument[] = [];
  for (const a of textArtifacts) {
    const hash = await sha256Hex(a.text as string);
    selfSources.push({
      id: `art_${hash.slice(0, 12)}`,
      name: `Submission (${submission.team}): ${a.name ?? a.type}`,
      text: (a.text as string).trim(),
      selfReported: true,
      artifactType: a.type,
      provenance: {
        sourceId: `submission:${submission.id}:${a.type}`,
        sourceName: `Submission (${submission.team}): ${a.name ?? a.type}`,
        accessMethod: "user-import",
        retrievedAt: now.toISOString(),
        contentHash: hash,
        licenseNote: "Submitted by the participant for evaluation.",
      },
    });
  }

  // The statement under review. It is the participant's claim, so it is typed as a hypothesis.
  const statementArtifact = STATEMENT_PRIORITY.map((t) => textArtifacts.find((a) => a.type === t)).find(Boolean);
  let dossier: Evaluation["dossier"] = null;
  let rubricResult;
  if (statementArtifact) {
    const text = (statementArtifact.text as string).trim();
    const hash = await sha256Hex(text);
    const problem = ProblemRecordSchema.parse({
      id: `sub_${hash.slice(0, 16)}`,
      title: `${submission.team}: ${statementArtifact.name ?? statementArtifact.type}`,
      statement: text.slice(0, 4000),
      kind: "hypothesis",
      provenance: [{ sourceId: `submission:${submission.id}`, sourceName: `Submission (${submission.team})`, accessMethod: "user-import", retrievedAt: now.toISOString(), contentHash: hash, licenseNote: "Submitted by the participant." }],
      createdAt: now.toISOString(),
    });
    dossier = await investigateProblem({
      problem,
      corpus: new Corpus(deps.independentRecords),
      extraSources: [...selfSources, ...(deps.extraSources ?? [])],
      rubric: round.rubric,
      model: deps.model,
      now,
    });
    rubricResult = dossier.result;
  } else {
    warnings.push("No text artifact allowed in this round was supplied, so no criterion could be assessed.");
    rubricResult = await evaluateRubric(round.rubric, [], []);
  }

  // Repository: static analysis only.
  let analysis: RepoAnalysis | null = null;
  let repo: RepoSummary | null = null;
  let repoFailure: string | null = null;
  let repoAccess: RepoAccess = { status: "not_supplied", detail: "No repository was part of this submission, or the round does not allow one." };
  const repoArtifact = submission.artifacts.find((a) => a.type === "github_repository" && a.url?.trim() && allowed.has("github_repository"));
  if (repoArtifact) {
    const provider = deps.repoProvider ?? ((u: string) => fetchGithubArchive(u));
    let handle: RepoHandle | undefined;
    try {
      handle = await provider((repoArtifact.url as string).trim());
      repoAccess = { status: "read", detail: "Read from the repository files. Nothing in it was run.", method: handle.info ? "github-archive" : "local-folder", ...(handle.info ? { skipped: handle.info.filesSkipped } : {}) };
      analysis = await analyzeRepo(handle.dir);
      repo = {
        url: (repoArtifact.url as string).trim(),
        fileCount: analysis.fileCount,
        testFileCount: analysis.testFileCount,
        languages: analysis.languages,
        hasCi: analysis.hasCi,
        hasReadme: analysis.hasReadme,
        topLevel: analysis.topLevel.slice(0, 40),
        truncated: analysis.truncated,
        placeholderSignals: analysis.placeholderSignals,
      };
    } catch (e) {
      repoFailure = e instanceof Error ? e.message : String(e);
      repoAccess = e instanceof RepoAccessError ? { status: e.status, detail: e.message } : { status: "failed", detail: repoFailure };
      warnings.push(`The repository could not be read: ${repoFailure}. Retry, and check the repository is public.`);
    } finally {
      await handle?.cleanup();
    }
  }

  // Sponsor technology
  const allText = selfSources.map((s) => s.text.toLowerCase()).join("\n");
  const technology: TechnologyReport[] = [];
  for (const req of round.mandatoryTechnologies) {
    const evidence: TechEvidence[] = [];
    const spec = techSpecByName(req.technology, deps.customTech);
    const nameHits = [req.technology, ...(spec ? [spec.name] : [])].map((n) => n.toLowerCase());
    if (nameHits.some((n) => allText.includes(n))) evidence.push({ type: "participant_declaration", detail: "The submission's documents mention it.", source: "submission documents" });
    let limits: string[] = [];
    if (analysis && spec) {
      const d = detectTechnology(analysis, spec);
      evidence.push(...d.evidence);
      limits = d.limits;
    } else if (analysis && !spec) {
      limits = [`No detection rules exist for '${req.technology}'. Add an organiser-defined technology spec. Only the participant's declaration was considered.`];
    } else if (repoFailure) {
      evidence.push({ type: "service_outage", detail: `Repository could not be read: ${repoFailure}` });
      limits = ["The repository check failed. Retry before drawing a conclusion."];
    } else {
      limits = ["No repository was supplied, so only the participant's declaration could be considered."];
    }
    const finding = checkTechCompliance({ technology: req.technology, minimumLevel: req.minimumLevel as 0 | 1 | 2 | 3 | 4, effect: req.effect }, evidence);
    technology.push({ ...finding, limits, evidenceDetails: evidence.map((e) => ({ type: e.type, detail: e.detail })) });
  }

  // Claims against code
  let implementation: Evaluation["implementation"] = [];
  if (analysis && submission.claims.length > 0) {
    const found = await checkClaims(deps.model, submission.claims, analysis);
    implementation = found.map((f) => ({ feature: f.feature, status: f.status, detail: f.detail, claim: f.claim, filesExamined: f.filesExamined, ...(f.checkFailed ? { checkFailed: true } : {}) }));
    const attempts = found.flatMap((f) => f.injectionAttempts);
    if (attempts.length > 0) warnings.push(`${attempts.length} instruction-like text(s) were found inside repository files and treated as data.`);
  } else if (submission.claims.length > 0) {
    warnings.push("Claims were listed but there is no readable repository to check them against.");
  }

  const recommendation = composeRecommendation({ artifacts, rubric: rubricResult, technology, implementation });
  const id = `eval_${(await sha256Hex(`${submission.id}|${now.toISOString()}|${rubricResult.rubricHash}`)).slice(0, 16)}`;
  const decision: DecisionRecord = openDecisionRecord(`dec_${id.slice(5)}`, submission.id, rubricResult, recommendation);

  const evaluation: Evaluation = {
    id,
    submissionId: submission.id,
    roundId: round.id,
    generatedAt: now.toISOString(),
    artifacts,
    notAnalysed,
    dossier,
    technology,
    implementation,
    repo,
    repoAccess,
    recommendation,
    decisionId: decision.id,
    warnings: [...warnings, ...(dossier?.warnings ?? [])],
  };
  return { evaluation, decision };
}