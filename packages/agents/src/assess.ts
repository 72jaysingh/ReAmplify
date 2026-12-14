import { z } from "zod";
import { CriterionAssessmentSchema, countsAsEvidence, type CriterionAssessment, type Evidence, type Rubric } from "@reamplify/core";
import type { ModelPort } from "./model.js";
import { buildPrompt } from "./prompt.js";
import { generateStructured } from "./structured.js";

const ProposalSchema = z.object({ assessments: z.array(z.unknown()) });

const OUTPUT_DESCRIPTION = `{
  "assessments": [
    { "status": "scored", "criterionId": "id", "score": 0-10, "evidenceIds": ["ev_..."], "rationale": "why this score follows from the cited evidence" },
    { "status": "unknown", "criterionId": "id", "reason": "why the evidence is not enough", "neededEvidence": "what would settle it" }
  ]
}
Give exactly one entry per rubric criterion. The reply must be valid JSON: "score" is a whole number from 0 to 10, written as a JSON number such as 7. An "unknown" entry has no "score" key at all, and the word unknown is only ever the value of "status".`;

export interface ProposedAssessments {
  assessments: CriterionAssessment[];
  warnings: string[];
  modelId: string;
}

/**
 * Asks the model to propose a score for each criterion from the evidence list, or to say "unknown".
 * The model does not decide the verdict. Its proposals are checked here (and again by the rubric engine):
 * citations must exist, and a score with nothing valid to stand on becomes unknown.
 */
export async function proposeAssessments(
  model: ModelPort,
  rubric: Rubric,
  problemStatement: string,
  evidence: Evidence[],
): Promise<ProposedAssessments> {
  const criteria = rubric.criteria.map((c) => `- ${c.id} (weight ${c.weight}): ${c.name}${c.description ? `. ${c.description}` : ""}`).join("\n");
  const evidenceText = evidence.length
    ? evidence
        .map((e) => `id=${e.id} | kind=${e.kind} | stance=${e.stance} | shows=${e.shows ?? "other"} | site=${e.provenance[0]?.sourceUrl ? (() => { try { return new URL(e.provenance[0]!.sourceUrl!).host; } catch { return "unknown"; } })() : e.provenance[0]?.sourceName ?? "none"} | claim=${e.claim}${e.quote ? ` | quote="${e.quote}"` : ""}`)
        .join("\n")
    : "(no evidence items)";
  const prompt = buildPrompt({
    charter:
      "You are the assessor. You score rubric criteria strictly from the evidence list. You are not the decision-maker: you only propose per-criterion assessments.",
    task: [
      "For each rubric criterion, either give a score from 0 to 10 backed by evidence ids from the list, or mark it unknown.",
      "Only evidence with kind=documented_observation can back a score. Items with kind=hypothesis are the agents' own reasoning and are not evidence.",
      "Take contradicting evidence into account. If evidence is thin, mixed or missing, choose unknown. Do not average over missing criteria.",
      "Several items from the same site are one source, not several. Evidence that a problem is common (shows=problem_exists) does not show that existing solutions fall short. Use the criterion description to decide what the evidence must show.",
      "",
      "Rubric criteria:",
      criteria,
    ].join("\n"),
    outputDescription: OUTPUT_DESCRIPTION,
    data: [
      { id: "problem", label: "Problem under review", text: problemStatement },
      { id: "evidence", label: "Evidence list", text: evidenceText },
    ],
  });
  const res = await generateStructured(model, { system: prompt.system, user: prompt.user, maxTokens: 2500, temperature: 0 }, ProposalSchema);

  const warnings: string[] = [];
  const evidenceById = new Map(evidence.map((e) => [e.id, e]));
  const validCriteria = new Set(rubric.criteria.map((c) => c.id));
  const seen = new Set<string>();
  const out: CriterionAssessment[] = [];

  for (const raw of res.value.assessments) {
    const parsed = CriterionAssessmentSchema.safeParse(raw);
    if (!parsed.success) {
      warnings.push(`Dropped a malformed assessment: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
      continue;
    }
    const a = parsed.data;
    if (!validCriteria.has(a.criterionId)) {
      warnings.push(`Dropped an assessment for unknown criterion '${a.criterionId}'.`);
      continue;
    }
    if (seen.has(a.criterionId)) {
      warnings.push(`Ignored a second assessment for '${a.criterionId}'.`);
      continue;
    }
    seen.add(a.criterionId);

    if (a.status === "scored") {
      const real = a.evidenceIds.filter((id) => evidenceById.has(id));
      const backing = real.filter((id) => countsAsEvidence(evidenceById.get(id) as Evidence));
      if (real.length !== a.evidenceIds.length) warnings.push(`'${a.criterionId}' cited evidence ids that do not exist. They were removed.`);
      if (backing.length === 0) {
        out.push({
          status: "unknown",
          criterionId: a.criterionId,
          reason: "No valid documented evidence backed the proposed score.",
          neededEvidence: "At least one documented observation from a source.",
          evidenceIds: [],
        });
        warnings.push(`'${a.criterionId}': proposed score discarded, no documented evidence behind it.`);
        continue;
      }
      out.push({ ...a, evidenceIds: real });
    } else {
      out.push(a);
    }
  }
  return { assessments: out, warnings, modelId: res.modelId };
}
