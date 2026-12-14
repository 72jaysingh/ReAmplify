import {
  EvidenceSchema,
  countsAsEvidence,
  evaluateRubric,
  independenceGroup,
  sourceCategory,
  type SourceCategory,
  sha256Hex,
  type CriterionAssessment,
  type Evidence,
  type ProblemRecord,
  type Rubric,
  type RubricResult,
} from "@reamplify/core";
import type { Corpus, RawRecord } from "@reamplify/ingest";
import { proposeAssessments } from "./assess.js";
import type { ModelPort } from "./model.js";
import { ROLES, findingsToEvidence, runRole, type DroppedFinding, type Role } from "./roles.js";
import { screenOutboundQuery } from "./screen.js";
import { sourceFromProblem, sourceFromRaw, type SourceDocument, type WebSearchPort } from "./sources.js";

export interface InvestigateInput {
  problem: ProblemRecord;
  /** Imported records the agents may cite. User ideas (hypotheses) are never used as sources. */
  corpus: Corpus;
  /** Pages already fetched by the caller. */
  extraSources?: SourceDocument[];
  rubric: Rubric;
  model: ModelPort;
  /** Optional. When absent, research is limited to imported records and supplied pages, and the dossier says so. */
  search?: WebSearchPort;
  fetchPage?: (url: string) => Promise<RawRecord>;
  maxCorpusSources?: number;
  maxSearchPages?: number;
  now?: Date;
}

export interface DossierSource {
  id: string;
  name: string;
  url?: string;
  accessMethod: string;
  licenseNote: string;
}

export interface DossierEvidence {
  evidence: Evidence;
  role: Role | "problem-record";
  criteria: string[];
  /** False for hypotheses. They are shown for transparency and never back a score. */
  countsAsEvidence: boolean;
  /** Every role that cited this same passage. Several roles citing one passage is still one piece of evidence. */
  citedBy?: (Role | "problem-record")[];
}

export interface Dossier {
  problem: ProblemRecord;
  generatedAt: string;
  sources: DossierSource[];
  evidence: DossierEvidence[];
  droppedFindings: DroppedFinding[];
  gaps: { role: Role; gaps: string[] }[];
  injectionAttempts: { role: Role; text: string }[];
  assessments: CriterionAssessment[];
  result: RubricResult;
  modelsUsed: string[];
  warnings: string[];
  researchScope: {
    importedSources: number;
    suppliedPages: number;
    webSearch: "used" | "not_configured" | "failed";
    /** Sources taken from the shared library of collected public posts. */
    librarySources?: number;
  };
  /** The sites the documented evidence comes from, with how many items each and what kind of site it is. Several items from one site are one source. */
  sourceSummary?: { site: string; items: number; category: SourceCategory }[];
  /** Set when the evidence came from earlier research kept in the shared library instead of a new search. */
  reusedFrom?: { topicId: string; researchedAt: string; summary: string };
}
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%$.]+/g, " ").trim();
/**
 * Merges evidence items that quote the same passage of the same source: equal quotes, or one quote contained in the other.
 * The first item is kept, the criteria of all of them are joined, and the roles that cited it are listed in citedBy.
 * Hypotheses (no quote) are merged only when their claim is identical.
 */
/** Documented evidence grouped by independent site, largest first. */
export function summariseSources(items: DossierEvidence[]): { site: string; items: number; category: SourceCategory }[] {
  const m = new Map<string, { site: string; items: number; category: SourceCategory }>();
  for (const e of items) {
    if (!e.countsAsEvidence) continue;
    const site = independenceGroup(e.evidence);
    const cur = m.get(site) ?? { site, items: 0, category: sourceCategory(e.evidence) };
    cur.items++;
    m.set(site, cur);
  }
  return [...m.values()].sort((a, b) => b.items - a.items);
}
export function dedupeEvidence(items: DossierEvidence[]): DossierEvidence[] {
  const out: DossierEvidence[] = [];
  for (const it of items) {
    const p = it.evidence.provenance[0];
    const src = p ? p.sourceUrl ?? p.sourceId : "none";
    const q = it.evidence.quote ? norm(it.evidence.quote) : "";
    const same = out.find((o) => {
      if (o.evidence.id === it.evidence.id) return true;
      if (o.countsAsEvidence !== it.countsAsEvidence) return false;
      const op = o.evidence.provenance[0];
      if ((op ? op.sourceUrl ?? op.sourceId : "none") !== src) return false;
      const oq = o.evidence.quote ? norm(o.evidence.quote) : "";
      if (!q || !oq) return !q && !oq && norm(o.evidence.claim) === norm(it.evidence.claim);
      return oq === q || (Math.min(oq.length, q.length) >= 24 && (oq.includes(q) || q.includes(oq)));
    });
    if (!same) {
      out.push({ ...it, criteria: [...it.criteria], citedBy: [it.role] });
      continue;
    }
    for (const c of it.criteria) if (!same.criteria.includes(c)) same.criteria.push(c);
    if (!same.citedBy?.includes(it.role)) same.citedBy = [...(same.citedBy ?? [same.role]), it.role];
  }
  return out;
}
/**
 * Evidence from one site is one voice, however many agents quote it. This says so when most of the evidence comes from a single site.
 * Returns null when the evidence is spread out enough or too thin to judge.
 */
export function concentrationWarning(evidence: DossierEvidence[]): string | null {
  const hosts = new Map<string, number>();
  let total = 0;
  for (const e of evidence) {
    if (e.role === "problem-record" || !e.countsAsEvidence) continue;
    const url = e.evidence.provenance[0]?.sourceUrl;
    if (!url) continue;
    let host: string;
    try { host = new URL(url).host.replace(/^www\./, ""); } catch { continue; }
    hosts.set(host, (hosts.get(host) ?? 0) + 1);
    total++;
  }
  if (total < 4) return null;
  const [top, n] = [...hosts.entries()].sort((a, b) => b[1] - a[1])[0] as [string, number];
  if (n / total <= 0.5) return null;
  return `${n} of ${total} evidence items come from one site (${top}), and the site may sell a product in this area. Repeated quotes from one site are not independent corroboration: this result rests on ${hosts.size} site${hosts.size === 1 ? "" : "s"}.`;
}
/** Earlier research on a similar problem, as kept in the shared library. Public evidence only. */
export interface ReusableResearch {
  topicId: string;
  summary: string;
  researchedAt: string;
  evidence: DossierEvidence[];
  sources: DossierSource[];
}
export interface ReuseInput {
  problem: ProblemRecord;
  rubric: Rubric;
  model: ModelPort;
  research: ReusableResearch;
  now?: Date;
}
/**
 * Builds a dossier from evidence found earlier for a similar problem. No search and no agents run, so only the assessment step uses the model.
 * The ruling is still computed now, from this problem and this rubric. The dossier says where the evidence came from and when.
 */
export async function investigateFromLibrary(input: ReuseInput): Promise<Dossier> {
  const { problem, rubric, model, research } = input;
  const now = input.now ?? new Date();
  const warnings: string[] = [`Evidence reused from earlier research on a similar problem (${research.researchedAt.slice(0, 10)}). Nothing new was searched. Check that it applies to this problem.`];
  const modelsUsed = new Set<string>();
  const evidence: DossierEvidence[] = [];
  if (problem.kind === "documented_observation") {
    const quote = problem.statement.trim().slice(0, 300);
    if (quote.length >= 12) {
      const own = EvidenceSchema.parse({
        id: `ev_${(await sha256Hex(`own|${problem.id}`)).slice(0, 16)}`,
        claim: `This problem is stated in ${problem.provenance[0]?.sourceName ?? "its source"}.`,
        quote, kind: "documented_observation", origin: "source", stance: "supports", provenance: problem.provenance,
      });
      evidence.push({ evidence: own, role: "problem-record", criteria: [], countsAsEvidence: true });
    }
  }
  const uniqueEvidence = dedupeEvidence([...evidence, ...research.evidence]);
  let assessments: CriterionAssessment[] = [];
  if (uniqueEvidence.some((e) => e.countsAsEvidence && e.role !== "problem-record")) {
    try {
      const proposed = await proposeAssessments(model, rubric, problem.statement, uniqueEvidence.map((e) => e.evidence));
      assessments = proposed.assessments;
      warnings.push(...proposed.warnings);
      modelsUsed.add(proposed.modelId);
    } catch (e) {
      warnings.push(`Assessment step failed: ${e instanceof Error ? e.message : String(e)}. Every criterion stays unknown.`);
    }
  } else {
    warnings.push("The earlier research held no documented evidence, so no criterion can be scored.");
  }
  const result = await evaluateRubric(rubric, assessments, uniqueEvidence.map((e) => e.evidence));
  warnings.push(...result.warnings);
  { const concentrated = concentrationWarning(uniqueEvidence); if (concentrated) warnings.push(concentrated); }
  const sourceSummary = summariseSources(uniqueEvidence);
  return {
    problem, generatedAt: now.toISOString(), sources: research.sources, evidence: uniqueEvidence, droppedFindings: [], gaps: [], injectionAttempts: [],
    assessments, result, modelsUsed: [...modelsUsed], warnings,
    researchScope: { importedSources: 0, suppliedPages: 0, webSearch: "not_configured" },
    sourceSummary,
    reusedFrom: { topicId: research.topicId, researchedAt: research.researchedAt, summary: research.summary },
  };
}

/**
 * Investigate, stress-test and decide for one problem.
 * The models gather and propose. The verdict is computed by the rubric engine from checked evidence only.
 */
export async function investigateProblem(input: InvestigateInput): Promise<Dossier> {
  const { problem, rubric, model } = input;
  const now = input.now ?? new Date();
  const warnings: string[] = [];
  const modelsUsed = new Set<string>();

  // 1. Sources
  const sources: SourceDocument[] = [];
  const hits = input.corpus.search(problem.statement, input.maxCorpusSources ?? 8, problem.id).filter((h) => h.record.kind === "documented_observation");
  for (const h of hits) sources.push(sourceFromProblem(h.record));
  const librarySources = hits.filter((h) => h.record.id.startsWith("lib_")).length;
  const importedSources = sources.length - librarySources;
  const suppliedPages = input.extraSources?.length ?? 0;
  if (input.extraSources) sources.push(...input.extraSources);

  let webSearch: Dossier["researchScope"]["webSearch"] = "not_configured";
  if (input.search && input.fetchPage) {
    try {
      // Personal identifiers and secrets are removed before the text leaves this machine.
      const screened = screenOutboundQuery(problem.statement.slice(0, 200));
      if (screened.redactions.length > 0) {
        warnings.push(`Before searching the web, removed text that looks like personal data or a secret: ${screened.redactions.map((r) => `${r.kind} x${r.count}`).join(", ")}. It was not sent.`);
      }
      if (screened.query.length < 8) throw new Error("nothing was left to search for after removing personal data");
      const results = await input.search.search(screened.query, input.maxSearchPages ?? 5);
      for (const r of results.slice(0, input.maxSearchPages ?? 5)) {
        try {
          sources.push(await sourceFromRaw(await input.fetchPage(r.url)));
        } catch (e) {
          warnings.push(`Could not read ${r.url}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      webSearch = "used";
    } catch (e) {
      webSearch = "failed";
      warnings.push(`Web search failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  } else {
    warnings.push("Web search is not configured. Research is limited to imported records and supplied pages.");
  }

  // 2. Evidence from the problem's own record (a documented observation that someone stated this problem)
  const evidence: DossierEvidence[] = [];
  if (problem.kind === "documented_observation") {
    const quote = problem.statement.trim().slice(0, 300);
    if (quote.length >= 12) {
      const own = EvidenceSchema.parse({
        id: `ev_${(await sha256Hex(`own|${problem.id}`)).slice(0, 16)}`,
        claim: `This problem is stated in ${problem.provenance[0]?.sourceName ?? "its source"}.`,
        quote,
        kind: "documented_observation",
        origin: "source",
        stance: "supports",
        provenance: problem.provenance,
      });
      evidence.push({ evidence: own, role: "problem-record", criteria: [], countsAsEvidence: true });
    }
  }

  // 3. Role agents
  const validCriteria = new Set(rubric.criteria.map((c) => c.id));
  const dropped: DroppedFinding[] = [];
  const gaps: Dossier["gaps"] = [];
  const injectionAttempts: Dossier["injectionAttempts"] = [];

  if (sources.length === 0) {
    warnings.push("No sources beyond the problem itself were found, so the research agents were not run. Import related records or supply pages.");
  } else {
    const settled = await Promise.allSettled(ROLES.map((role) => runRole(model, role, problem, sources, rubric)));
    let succeeded = 0;
    for (let i = 0; i < ROLES.length; i++) {
      const role = ROLES[i] as Role;
      const s = settled[i] as PromiseSettledResult<Awaited<ReturnType<typeof runRole>>>;
      if (s.status === "rejected") {
        warnings.push(`${role} agent failed: ${s.reason instanceof Error ? s.reason.message : String(s.reason)}`);
        continue;
      }
      succeeded++;
      modelsUsed.add(s.value.modelId);
      const conv = await findingsToEvidence(role, s.value.output.findings, sources, validCriteria, {
        isHypothesis: problem.kind === "hypothesis",
        ...(problem.kind === "documented_observation" ? { source: sourceFromProblem(problem) } : {}),
      });
      dropped.push(...conv.dropped);
      for (const it of conv.items) {
        evidence.push({ evidence: it.evidence, role: it.role, criteria: it.criteria, countsAsEvidence: countsAsEvidence(it.evidence) });
      }
      if (s.value.output.gaps.length) gaps.push({ role, gaps: s.value.output.gaps });
      for (const t of s.value.output.injectionAttempts) injectionAttempts.push({ role, text: t });
    }
    if (succeeded === 0) throw new Error(`All research agents failed. ${warnings.join(" ")}`);
  }
  if (dropped.length > 0) warnings.push(`${dropped.length} finding(s) were dropped because their quote could not be verified in the cited source.`);

  // Several agents often quote the same passage of the same source. That is one piece of evidence, not several.
  const uniqueEvidence = dedupeEvidence(evidence);
  const merged = evidence.length - uniqueEvidence.length;
  if (merged > 0) warnings.push(`${merged} evidence item(s) repeated a passage another agent had already quoted from the same source, and were merged into it.`);

  // 4. Propose per-criterion assessments, then let the engine decide
  let assessments: CriterionAssessment[] = [];
  if (sources.length === 0) {
    // The problem's own record only shows someone stated it. It is not independent research, so nothing is scored from it.
    warnings.push("Nothing was researched independently, so no criterion is scored.");
  } else if (uniqueEvidence.some((e) => e.countsAsEvidence)) {
    try {
      const proposed = await proposeAssessments(model, rubric, problem.statement, uniqueEvidence.map((e) => e.evidence));
      assessments = proposed.assessments;
      warnings.push(...proposed.warnings);
      modelsUsed.add(proposed.modelId);
    } catch (e) {
      warnings.push(`Assessment step failed: ${e instanceof Error ? e.message : String(e)}. Every criterion stays unknown.`);
    }
  } else {
    warnings.push("No documented evidence was found, so no criterion can be scored.");
  }

  const result = await evaluateRubric(rubric, assessments, uniqueEvidence.map((e) => e.evidence));
  warnings.push(...result.warnings);
  { const concentrated = concentrationWarning(uniqueEvidence); if (concentrated) warnings.push(concentrated); }
  const sourceSummary = summariseSources(uniqueEvidence);

  return {
    problem,
    generatedAt: now.toISOString(),
    sources: sources.map((s) => ({
      id: s.id,
      name: s.name,
      ...(s.url ? { url: s.url } : {}),
      accessMethod: s.provenance.accessMethod,
      licenseNote: s.provenance.licenseNote,
    })),
    evidence: uniqueEvidence,
    droppedFindings: dropped,
    gaps,
    injectionAttempts,
    assessments,
    result,
    modelsUsed: [...modelsUsed],
    warnings,
    researchScope: { importedSources, suppliedPages, webSearch, ...(librarySources ? { librarySources } : {}) },
    sourceSummary,
  };
}
