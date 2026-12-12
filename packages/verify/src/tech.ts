import type { TechEvidence } from "@reamplify/core";
import type { RepoAnalysis } from "./analyze.js";

/**
 * Describes how to look for one technology in a repository. Organisers can add their own.
 * - packages: dependency names (exact, or a prefix when it ends with '*').
 * - importPatterns: how code references it (import, require, SDK module names).
 * - usagePatterns: calls that show the code does something with it. Optional. When present, code_integration needs one of them.
 * - configFiles: file path patterns that configure it (matched against repo-relative paths).
 */
export interface TechSpec {
  name: string;
  packages: string[];
  importPatterns: string[];
  usagePatterns?: string[];
  configFiles?: string[];
}

export const BUILTIN_TECH: TechSpec[] = [
  {
    name: "AWS Amplify",
    packages: ["aws-amplify", "@aws-amplify/*", "@aws-amplifygen3/*"],
    importPatterns: ["aws-amplify", "@aws-amplify/", "@aws-amplifygen3/"],
    usagePatterns: ["Amplify\\.configure", "defineBackend", "defineData", "defineAuth", "generateClient", "createClient", "signIn\\(", "backend-client"],
    configFiles: ["^amplify/", "^amplify\\.ya?ml$", "^amplify\\.jsonc?$", "amplify_outputs\\.json$"],
  },
  {
    name: "Amazon Bedrock",
    packages: ["@aws-sdk/client-bedrock-runtime", "@aws-sdk/client-bedrock", "@aws-sdk/client-bedrock-agent-runtime", "boto3"],
    importPatterns: ["@aws-sdk/client-bedrock", "bedrock-runtime", "bedrock_runtime"],
    usagePatterns: ["ConverseCommand", "ConverseStream", "InvokeModel", "converse\\(", "invoke_model", "InvokeAgent"],
  },
  {
    name: "OpenAI",
    packages: ["openai"],
    importPatterns: ["from ['\"]openai['\"]", "require\\(['\"]openai['\"]\\)", "^\\s*import openai", "from openai"],
    usagePatterns: ["chat\\.completions", "responses\\.create", "completions\\.create", "OpenAI\\("],
  },
  {
    name: "Anthropic Claude",
    packages: ["@anthropic-ai/sdk", "anthropic"],
    importPatterns: ["@anthropic-ai/sdk", "^\\s*import anthropic", "from anthropic"],
    usagePatterns: ["messages\\.create", "Anthropic\\(", "client\\.messages"],
  },
  {
    name: "Google Cloud Platform",
    packages: ["@google-cloud/*", "firebase-admin", "google-cloud-*", "google-generativeai", "@google/generative-ai"],
    importPatterns: ["@google-cloud/", "firebase-admin", "google\\.cloud", "@google/generative-ai", "google\\.generativeai"],
    usagePatterns: ["new [A-Z][A-Za-z]+\\(", "initializeApp", "GenerativeModel", "generate_content", "generateContent"],
    configFiles: ["^app\\.ya?ml$", "^firebase\\.json$", "^cloudbuild\\.ya?ml$"],
  },
];

function pkgMatches(pkg: string, patterns: string[]): boolean {
  return patterns.some((p) => (p.endsWith("*") ? pkg.startsWith(p.slice(0, -1)) : pkg === p));
}

export interface TechDetection {
  technology: string;
  evidence: TechEvidence[];
  /** Everything this detection cannot establish. Shown to the reviewer. */
  limits: string[];
}

/**
 * Turns repository facts into technology evidence.
 * - A dependency or config file is `dependency_presence`. It shows intent, not use.
 * - A reference in non-test, non-mock source plus a usage call is `code_integration`.
 * Nothing here reaches level 3: static reading cannot show the code actually ran.
 */
export function detectTechnology(analysis: RepoAnalysis, spec: TechSpec): TechDetection {
  const evidence: TechEvidence[] = [];
  for (const m of analysis.manifests) {
    const hit = m.dependencies.filter((d) => pkgMatches(d, spec.packages));
    if (hit.length > 0) {
      evidence.push({ type: "dependency_presence", detail: `${m.file} lists ${hit.slice(0, 5).join(", ")}`, source: m.file });
    }
  }
  const configRes = (spec.configFiles ?? []).map((p) => new RegExp(p));
  const cfg = analysis.files.filter((f) => configRes.some((r) => r.test(f.path))).map((f) => f.path);
  if (cfg.length > 0) evidence.push({ type: "dependency_presence", detail: `Configuration present: ${cfg.slice(0, 3).join(", ")}`, source: cfg[0] as string });

  const importRes = spec.importPatterns.map((p) => new RegExp(p, "m"));
  const usageRes = (spec.usagePatterns ?? []).map((p) => new RegExp(p, "m"));
  const importFiles: string[] = [];
  const integrated: { file: string; usage: string }[] = [];
  for (const f of analysis.files) {
    if (f.isTest) continue;
    if (!importRes.some((r) => r.test(f.content))) continue;
    importFiles.push(f.path);
    if (usageRes.length === 0) {
      integrated.push({ file: f.path, usage: "referenced" });
    } else {
      const u = usageRes.find((r) => r.test(f.content));
      if (u) integrated.push({ file: f.path, usage: u.source });
    }
  }
  if (integrated.length > 0) {
    evidence.push({
      type: "code_integration",
      detail: `Non-test source references and uses it in ${integrated.length} file(s), for example ${integrated.slice(0, 3).map((i) => i.file).join(", ")}`,
      source: integrated[0]?.file as string,
    });
  } else if (importFiles.length > 0) {
    evidence.push({
      type: "dependency_presence",
      detail: `Referenced in ${importFiles.slice(0, 3).join(", ")} but no call that uses it was found.`,
      source: importFiles[0] as string,
    });
  }

  return {
    technology: spec.name,
    evidence,
    limits: [
      "Static reading cannot show that the code ran, that the call is reachable, or that the service was actually used.",
      "Operational use (level 3) needs runtime records or an observed run.",
      ...(analysis.truncated ? ["The repository exceeded the read limits. Some files were not examined."] : []),
    ],
  };
}

export function techSpecByName(name: string, custom: TechSpec[] = []): TechSpec | undefined {
  const all = [...custom, ...BUILTIN_TECH];
  const n = name.trim().toLowerCase();
  return all.find((t) => t.name.toLowerCase() === n) ?? all.find((t) => t.name.toLowerCase().includes(n) || n.includes(t.name.toLowerCase()));
}
