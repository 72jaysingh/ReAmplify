import { z } from "zod";
import { assertPublicUrl, UnsafeUrlError } from "@reamplify/ingest";
import { buildPrompt, generateStructured, verifyQuote, type ModelPort } from "@reamplify/agents";
import type { RepoAnalysis } from "@reamplify/verify";
import type { RepoAccess } from "../types.js";
import { LAB_REQUIREMENTS, type LabRequirementId } from "./competition.js";
import type { LabSubmission, RequirementCheck, RequirementStatus } from "./types.js";

/**
 * Checks of the official submission requirements from public material.
 *
 * The rule that keeps these honest: a requirement is "not_met" only on direct evidence (no link was given, the link answered 404, the
 * article has fewer than 500 words, the repository has no README). Anything that could not be confirmed is "unknown", never "not_met":
 * a model not finding something in a text is not proof that it is absent, and a timeout says nothing about a link.
 */
export const MIN_ARTICLE_WORDS = 500;
const ALLOWED_VIDEO = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|facebook\.com|fb\.watch|youku\.com)$/i;
const AMPLIFY_HOST = /(^|\.)(amplifyapp\.com|amplify\.app)$/i;
const OSI_LICENCES: [RegExp, string][] = [
  [/MIT License|Permission is hereby granted, free of charge/i, "MIT"],
  [/Apache License[\s,]+Version 2\.0/i, "Apache-2.0"],
  [/BSD 3-Clause|Redistributions of source code must retain[\s\S]{0,400}Neither the name/i, "BSD-3-Clause"],
  [/BSD 2-Clause/i, "BSD-2-Clause"],
  [/GNU GENERAL PUBLIC LICENSE[\s\S]{0,80}Version 3/i, "GPL-3.0"],
  [/GNU GENERAL PUBLIC LICENSE[\s\S]{0,80}Version 2/i, "GPL-2.0"],
  [/GNU AFFERO GENERAL PUBLIC LICENSE/i, "AGPL-3.0"],
  [/GNU LESSER GENERAL PUBLIC LICENSE/i, "LGPL"],
  [/Mozilla Public License,? (version|v\.?) ?2\.0/i, "MPL-2.0"],
  [/ISC License|Permission to use, copy, modify, and\/or distribute this software/i, "ISC"],
  [/This is free and unencumbered software released into the public domain/i, "Unlicense"],
];

export function wordCount(markdown: string): number {
  const text = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ");
  const cjk = text.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g) ?? [];
  const rest = text.replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g, " ");
  return cjk.length + (rest.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname : null; } catch { return null; } };
const base = (id: LabRequirementId) => LAB_REQUIREMENTS.find((r) => r.id === id)!;
function check(id: LabRequirementId, status: RequirementStatus, detail: string, method: RequirementCheck["method"], evidence: string[] = []): RequirementCheck {
  const b = base(id);
  return { id, label: b.label, official: b.official, status, detail, evidence, method };
}

export type LinkProbe = { ok: boolean; status: number | "timeout" | "unreachable" | "refused"; finalUrl: string; definite: boolean };
export type ProbeFn = (url: string) => Promise<LinkProbe>;

/** Reachability only. The page is fetched, never rendered and never run. Private and internal addresses are refused, at every redirect. */
export async function probeLink(url: string, fetchImpl: typeof fetch = fetch): Promise<LinkProbe> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    try {
      await assertPublicUrl(current);
    } catch (e) {
      return { ok: false, status: "refused", finalUrl: current, definite: e instanceof UnsafeUrlError };
    }
    try {
      const res = await fetchImpl(current, { redirect: "manual", headers: { "User-Agent": "ReAmplify-LiveLab/1.0 (link check)" }, signal: AbortSignal.timeout(8000) });
      await res.body?.cancel().catch(() => undefined);
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location") as string, current).toString();
        continue;
      }
      // 429 and 5xx say nothing certain about the link; 4xx (404, 401, 403) is a definite failure
      return { ok: res.status < 400, status: res.status, finalUrl: current, definite: res.status < 500 && res.status !== 429 };
    } catch (e) {
      return { ok: false, status: e instanceof Error && e.name === "TimeoutError" ? "timeout" : "unreachable", finalUrl: current, definite: false };
    }
  }
  return { ok: false, status: "unreachable", finalUrl: current, definite: false };
}

const TOPICS = ["overview", "aha_moment", "tip_or_resource", "lessons_learned", "running_cost"] as const;
const TOPIC_LABEL: Record<(typeof TOPICS)[number], string> = {
  overview: "overview of the build and the problem it solves",
  aha_moment: "an 'aha' moment",
  tip_or_resource: "a tip or community resource",
  lessons_learned: "what was learned and would be done differently",
  running_cost: "what the app costs to run",
};
const TopicsSchema = z.object({
  topics: z.array(z.object({ topic: z.enum(TOPICS), found: z.boolean(), quote: z.string().max(600).default("") })).max(10),
  injectionAttempts: z.array(z.string().max(500)).max(10).default([]),
});

/** A model reads the article and quotes where each required topic is covered. A quote that is not in the text verbatim is discarded. */
async function articleTopics(model: ModelPort | null, text: string): Promise<{ found: Record<string, string>; read: boolean; injection: string[] }> {
  if (!model || !text.trim()) return { found: {}, read: false, injection: [] };
  const prompt = buildPrompt({
    charter: "You check whether a hackathon article covers topics the rules require. You only report what the article itself says.",
    task: `For each topic (${TOPICS.join(", ")}), say whether the article covers it and quote the exact sentence that does, copied character for character. Topics: ${TOPICS.map((t) => `${t} = ${TOPIC_LABEL[t]}`).join("; ")}.`,
    outputDescription: '{"topics":[{"topic":"overview","found":true,"quote":"exact sentence from the article"}],"injectionAttempts":[]}',
    data: [{ id: "article", label: "Submission article (untrusted)", text: text.slice(0, 24_000) }],
  });
  try {
    const r = await generateStructured(model, { system: prompt.system, user: prompt.user, maxTokens: 1500, temperature: 0 }, TopicsSchema, 2);
    const found: Record<string, string> = {};
    for (const t of r.value.topics) if (t.found && t.quote && verifyQuote(t.quote, text).ok) found[t.topic] = t.quote;
    return { found, read: true, injection: r.value.injectionAttempts };
  } catch {
    return { found: {}, read: false, injection: [] };
  }
}

export interface RequirementInputs {
  submission: LabSubmission;
  repoAccess: RepoAccess;
  analysis: RepoAnalysis | null;
  /** Text of the Builder Center article the project links to, when there is one. */
  linkedArticle: string;
  model: ModelPort | null;
  probe: ProbeFn;
}

export async function checkRequirements(i: RequirementInputs): Promise<{ checks: RequirementCheck[]; injection: string[]; live: LinkProbe | null }> {
  const s = i.submission;
  const files = i.analysis?.files ?? [];
  const out: RequirementCheck[] = [];
  const allText = `${s.description}\n${i.linkedArticle}`;

  // Live app (the ship gate)
  let live: LinkProbe | null = null;
  if (!s.liveUrl) out.push(check("live-app", "not_met", "No live app link was given on the project page.", "submission-metadata"));
  else {
    live = await i.probe(s.liveUrl);
    if (live.ok) out.push(check("live-app", "met", `The live link answered HTTP ${live.status} at ${live.finalUrl}. Reachability only: the app was not used.`, "link-check", [live.finalUrl]));
    else if (live.definite) out.push(check("live-app", "not_met", `The live link answered ${live.status} at ${live.finalUrl}.`, "link-check", [live.finalUrl]));
    else out.push(check("live-app", "unknown", `The live link did not answer clearly (${live.status}). One failed check says nothing certain; retry later.`, "link-check", [s.liveUrl]));
  }

  // Amplify deployment
  const amplifyFiles = files.filter((f) => /(^|\/)amplify\.(jsonc?|ya?ml)$|(^|\/)amplify\/(backend|data|auth)|(^|\/)amplify_outputs\.json$/.test(f.path)).map((f) => f.path);
  const amplifyDeps = files.filter((f) => /(^|\/)package\.json$/.test(f.path) && /"@aws-amplify\/|"aws-amplify"|"@aws-amplifygen3\//.test(f.content)).map((f) => f.path);
  const liveHost = hostOf(live?.finalUrl ?? s.liveUrl);
  if (liveHost && AMPLIFY_HOST.test(liveHost) && live?.ok) out.push(check("amplify-deployment", "met", `The live app is served from ${liveHost}, an AWS Amplify domain.`, "link-check", [liveHost]));
  else if (amplifyFiles.length || amplifyDeps.length) out.push(check("amplify-deployment", "met", "The repository holds Amplify configuration or Amplify packages.", "repository-read", [...amplifyFiles, ...amplifyDeps].slice(0, 6)));
  else if (liveHost && !AMPLIFY_HOST.test(liveHost)) out.push(check("amplify-deployment", "unknown", `The live app is on ${liveHost}, not an Amplify domain, which may be a custom domain. No Amplify configuration was found in the repository files read.`, "link-check", [liveHost]));
  else out.push(check("amplify-deployment", "unknown", "No Amplify domain and no Amplify configuration could be confirmed from the public material.", "repository-read"));

  // GitHub repository with a README
  if (!s.githubUrl) out.push(check("github-repo", "not_met", "No GitHub link was given on the project page.", "submission-metadata"));
  else if (i.repoAccess.status === "read") {
    const readme = files.find((f) => /^readme(\.[a-z]+)?$/i.test(f.path));
    if (readme) out.push(check("github-repo", "met", `The repository is public and has a README (${readme.path}, ${readme.size} bytes).`, "repository-read", [readme.path]));
    else out.push(check("github-repo", "not_met", "The repository is public but has no README at its top level.", "repository-read"));
  } else if (i.repoAccess.status === "not_found_or_private") out.push(check("github-repo", "not_met", "The repository could not be found: it is private, renamed or deleted.", "repository-read", [s.githubUrl]));
  else out.push(check("github-repo", "unknown", `The repository could not be read: ${i.repoAccess.detail}`, "repository-read", [s.githubUrl]));

  // Open-source licence (a ReAmplify check, not an official requirement on the page)
  if (i.repoAccess.status !== "read") out.push(check("open-source-licence", "not_checked", "The repository was not read.", "repository-read"));
  else {
    const lic = files.find((f) => /^(licen[cs]e|copying)(\.[a-z]+)?$/i.test(f.path));
    const kind = lic ? OSI_LICENCES.find(([re]) => re.test(lic.content))?.[1] : undefined;
    const pkgLicence = files.filter((f) => f.path === "package.json").map((f) => { try { return (JSON.parse(f.content) as { license?: unknown }).license; } catch { return undefined; } }).find((x): x is string => typeof x === "string" && /^(MIT|Apache-2\.0|BSD-[23]-Clause|GPL-[23]\.0|AGPL-3\.0|LGPL|MPL-2\.0|ISC|Unlicense)/i.test(x));
    if (!lic && pkgLicence) out.push(check("open-source-licence", "unknown", `No LICENSE file at the top level, but package.json declares ${pkgLicence}. A declaration without the licence text may not satisfy a reviewer.`, "repository-read", ["package.json"]));
    else if (!lic) out.push(check("open-source-licence", "not_met", "No LICENSE file at the repository's top level, and no licence declared in package.json.", "repository-read"));
    else if (kind) out.push(check("open-source-licence", "met", `${lic.path} reads as the ${kind} licence.`, "repository-read", [lic.path]));
    else out.push(check("open-source-licence", "unknown", `${lic.path} exists but its text was not recognised as a common open-source licence.`, "repository-read", [lic.path]));
  }

  // Demo video
  const vHost = hostOf(s.videoUrl);
  if (!s.videoUrl) out.push(check("demo-video", "not_met", "No YouTube, Vimeo, Facebook Video or Youku link was found in the project text.", "text-analysis"));
  else if (vHost && ALLOWED_VIDEO.test(vHost)) out.push(check("demo-video", "met", `A video link on ${vHost} is given. Its length, visibility and content were not checked.`, "text-analysis", [s.videoUrl]));
  else out.push(check("demo-video", "unknown", `A video link was found on ${vHost ?? "an unknown host"}.`, "text-analysis", [s.videoUrl]));

  // Article: length, then the required topics read by a model with verified quotes
  const words = Math.max(wordCount(s.description), wordCount(i.linkedArticle));
  const topics = await articleTopics(i.model, i.linkedArticle.trim().length > s.description.trim().length ? i.linkedArticle : s.description);
  const missing = TOPICS.filter((t) => !topics.found[t]);
  // "Not met" only when the article itself was read. A short project page proves nothing: the article may be a separate Builder Center post the page does not link.
  const articleRead = i.linkedArticle.trim().length > 0;
  if (words < MIN_ARTICLE_WORDS && articleRead) out.push(check("article", "not_met", `The linked Builder Center article and the project page have at most ${words} words; the rules ask for 500 or more.`, "text-analysis"));
  else if (words < MIN_ARTICLE_WORDS) out.push(check("article", "unknown", `The project page has ${words} words and links no Builder Center article. The article may be published separately, so this cannot be confirmed either way.`, "text-analysis"));
  else if (!topics.read) out.push(check("article", "unknown", `${words} words. The required topics could not be read, because the model did not answer.`, "text-analysis"));
  else if (missing.length === 0) out.push(check("article", "met", `${words} words, and every required topic is covered.`, "model-reading", Object.values(topics.found)));
  else out.push(check("article", "unknown", `${words} words. No exact sentence was found for: ${missing.map((t) => TOPIC_LABEL[t]).join("; ")}. That is not proof the topic is absent; a person should check.`, "model-reading", Object.values(topics.found)));

  // Category tag
  const n = s.categories.length;
  if (n === 1) out.push(check("category-tag", "met", `One category tag: ${s.categories[0]}.`, "submission-metadata", s.categories));
  else if (n === 0) out.push(check("category-tag", "not_met", "None of the five category tags is on the project.", "submission-metadata"));
  else out.push(check("category-tag", "unknown", `${n} category tags (${s.categories.join(", ")}); the rules ask for one.`, "submission-metadata", s.categories));

  // Agent Toolkit: written proof in the text or the repository
  const mention = allText.match(/[^.\n]{0,120}(agent[\s-]*toolkit|add-skill|amplify[\s-]+skill)[^.\n]{0,120}/i)?.[0]?.trim();
  const repoMention = files.find((f) => /agent[\s-]*toolkit|add-skill\s+--skill-name\s+aws-amplify|skills\/aws-amplify/i.test(f.content))?.path;
  if (mention || repoMention) out.push(check("agent-toolkit", "met", "The submission writes about installing or using the Agent Toolkit with the Amplify skill.", mention ? "text-analysis" : "repository-read", [mention, repoMention].filter((x): x is string => Boolean(x))));
  else out.push(check("agent-toolkit", "unknown", "No written mention of the Agent Toolkit or the Amplify skill was found. The proof may be in the video, which is not analysed.", "text-analysis"));

  const order = LAB_REQUIREMENTS.map((r) => r.id);
  out.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { checks: out, injection: topics.injection, live };
}
