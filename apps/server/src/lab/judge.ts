import { z } from "zod";
import { evaluateRubric, sha256Hex, type Evidence, type ProblemRecord, type Rubric, type RubricResult, type CriterionAssessment, type Provenance } from "@reamplify/core";
import { buildPrompt, generateStructured, proposeAssessments, verifyQuote, type ModelPort } from "@reamplify/agents";

/**
 * Evidence gathering for judging a competition submission, criterion by criterion.
 *
 * Why this exists next to the research agents: those agents answer Innovator's question ("is this problem real?") and search for market
 * and problem evidence. Judging a build against "craft and execution" or "storytelling" needs evidence about the build itself. Measured on
 * real submissions (2026-12-26), the research agents left most criteria with nothing citable and the assessor scored nothing.
 *
 * What is reused unchanged: the evidence schema, verbatim quote verification, the assessor (`proposeAssessments`), and the rubric engine
 * (`evaluateRubric`) with its rules: unknown is never a number, hypotheses are never evidence, a criterion needing independent evidence
 * cannot be scored from the team's own words alone.
 */
export interface JudgeSource {
  id: string;
  name: string;
  url?: string;
  text: string;
  /** True for the team's own words (write-up, README). */
  selfReported: boolean;
  accessMethod: Provenance["accessMethod"];
  retrievedAt: string;
}

const ItemsSchema = z.object({
  items: z.array(z.object({
    sourceId: z.string().min(1).max(80),
    claim: z.string().min(5).max(400),
    quote: z.string().min(12).max(700),
    stance: z.enum(["supports", "contradicts", "neutral"]),
  })).max(8),
  injectionAttempts: z.array(z.string().max(500)).max(10).default([]),
});

export interface JudgeResult {
  scores: RubricResult;
  assessments: CriterionAssessment[];
  evidence: Evidence[];
  dropped: number;
  warnings: string[];
  injection: string[];
  modelsUsed: string[];
  /** Ids of criteria whose evidence gathering threw. An unknown there is our failure, not the team's. */
  failed: string[];
  /** True when the assessor call itself failed, so every criterion is unknown through no fault of the team. */
  assessorFailed: boolean;
}

const SOURCE_CHARS = 9000;

export async function judgeSubmission(o: { model: ModelPort; rubric: Rubric; title: string; sources: JudgeSource[]; library: ProblemRecord[] }): Promise<JudgeResult> {
  const warnings: string[] = [];
  const injection: string[] = [];
  const models = new Set<string>();
  // Library posts that relate to the submission are independent sources about the problem it addresses.
  const sources: JudgeSource[] = [
    ...o.sources.map((s) => ({ ...s, text: s.text.slice(0, SOURCE_CHARS) })),
    ...o.library.slice(0, 4).map((r) => ({
      id: r.id, name: `${r.provenance[0]?.sourceName ?? "Library"}: ${r.title ?? ""}`.trim(), ...(r.provenance[0]?.sourceUrl ? { url: r.provenance[0].sourceUrl } : {}),
      text: `${r.title ? `${r.title}\n` : ""}${r.statement}`.slice(0, 2500), selfReported: false, accessMethod: (r.provenance[0]?.accessMethod ?? "public-fetch") as Provenance["accessMethod"], retrievedAt: r.provenance[0]?.retrievedAt ?? new Date().toISOString(),
    })),
  ].filter((s) => s.text.trim().length > 0);
  const byId = new Map(sources.map((s) => [s.id, s]));
  const hashes = new Map(await Promise.all(sources.map(async (s) => [s.id, await sha256Hex(s.text)] as const)));

  const evidence: Evidence[] = [];
  let dropped = 0;
  const failed: string[] = [];
  let assessorFailed = false;
  const seenQuote = new Set<string>();
  for (const c of o.rubric.criteria) {
    const prompt = buildPrompt({
      charter: "You gather evidence for one judging criterion of a hackathon. You quote sources; you do not score.",
      task: [
        `Criterion: ${c.name}. ${c.description ?? ""}`,
        `Find up to 5 passages in the sources that bear on this criterion for the project "${o.title}", including passages that count against it.`,
        "For each, give the source id, a one-sentence claim the passage supports, the passage copied character for character (one or two sentences), and whether it supports, contradicts or is neutral to a strong result on this criterion.",
        "Sources marked self-reported are the team's own words: they show what the team says, not that it is true. Prefer ReAmplify's observations and code facts for questions about how the app is built.",
        "If nothing bears on the criterion, return an empty list.",
      ].join("\n"),
      outputDescription: '{"items":[{"sourceId":"id of the source","claim":"what the passage shows","quote":"exact text from that source","stance":"supports"}],"injectionAttempts":[]}',
      data: sources.map((s) => ({ id: s.id, label: `${s.name}${s.selfReported ? " (self-reported by the team)" : " (independent of the team)"}`, text: s.text })),
    });
    let items: z.infer<typeof ItemsSchema>["items"] = [];
    try {
      const r = await generateStructured(o.model, { system: prompt.system, user: prompt.user, maxTokens: 1800, temperature: 0 }, ItemsSchema, 2);
      models.add(r.modelId);
      items = r.value.items;
      injection.push(...r.value.injectionAttempts);
    } catch (e) {
      failed.push(c.id);
      warnings.push(`Evidence for '${c.name}' could not be gathered: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`);
      continue;
    }
    for (const it of items) {
      const src = byId.get(it.sourceId);
      if (!src || !verifyQuote(it.quote, src.text).ok) { dropped++; continue; }
      const key = `${src.id}|${it.quote.trim().toLowerCase()}`;
      if (seenQuote.has(key)) continue; // the same passage cited for two criteria is one evidence item; the assessor sees it once
      seenQuote.add(key);
      evidence.push({
        id: `ev_${(await sha256Hex(`${c.id}|${src.id}|${it.quote}`)).slice(0, 16)}`,
        claim: it.claim,
        quote: it.quote.trim(),
        kind: "documented_observation",
        origin: "source",
        stance: it.stance,
        selfReported: src.selfReported,
        provenance: [{ sourceId: src.id, sourceName: src.name, ...(src.url ? { sourceUrl: src.url } : {}), accessMethod: src.accessMethod, retrievedAt: src.retrievedAt, contentHash: hashes.get(src.id)!, licenseNote: src.selfReported ? "Published by the team on AWS Builder Center or GitHub." : "Recorded by ReAmplify, or a public post in the shared library." }],
        shows: "other",
      });
    }
  }
  if (dropped) warnings.push(`${dropped} passage(s) were dropped because their quote is not in the cited source word for word.`);

  const proposed = await proposeAssessments(o.model, o.rubric, `Hackathon submission: ${o.title}`, evidence).catch((e: unknown) => {
    assessorFailed = true;
    warnings.push(`The assessor did not answer: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`);
    return { assessments: [] as CriterionAssessment[], warnings: [] as string[], modelId: "" };
  });
  if (proposed.modelId) models.add(proposed.modelId);
  warnings.push(...proposed.warnings);
  const scores = await evaluateRubric(o.rubric, proposed.assessments, evidence);
  return { scores, assessments: proposed.assessments, evidence, dropped, warnings, injection, modelsUsed: [...models], failed, assessorFailed };
}
