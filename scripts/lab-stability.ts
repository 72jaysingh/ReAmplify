// Scores a sample of already evaluated entries twice (same inputs, no cache) and reports how far the two scores move.
// Real model calls (Groq if keys are set, then Amazon Nova on Bedrock) and real repository downloads; real search only when TAVILY_API_KEY is set.
// Run: npx tsx scripts/lab-stability.ts [--n 30]. Never runs the full list: n is capped at 50.
// If data/store/lab.json has no submissions or a one-call model ping fails, it prints "not run: <reason>" and exits 0.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BedrockModel, BudgetedModel, DEFAULT_BEDROCK_MODEL_IDS, FallbackChain, KeyRotatingModel, OpenAICompatibleModel, TavilySearch, type ModelPort } from "@reamplify/agents";
import { composeLabDecision } from "../apps/server/src/lab/decision.js";
import { readRepository, runLabEvaluation } from "../apps/server/src/lab/pipeline.js";
import { flipCount, rankedSpearman, spread, type StabilityEntry } from "../apps/server/src/lab/stability.js";
import type { LabEvaluation, LabSubmission } from "../apps/server/src/lab/types.js";
try { process.loadEnvFile(".env"); } catch { /* no .env: use the environment as it is */ }
const stop = (why: string): never => { console.log(`not run: ${why}`); process.exit(0); };
const nArg = process.argv.indexOf("--n");
const n = Math.min(50, Math.max(1, nArg >= 0 ? Number(process.argv[nArg + 1]) || 30 : 30));
const file = resolve(process.env.REAMPLIFY_DATA_DIR ?? "data/store", "lab.json");
if (!existsSync(file)) stop(`${file} does not exist (no local lab data).`);
const snap = JSON.parse(readFileSync(file, "utf8")) as { subs?: LabSubmission[]; evals?: LabEvaluation[] };
const subs = (snap.subs ?? []).filter((s) => !s.removed);
if (subs.length === 0) stop("the local lab data holds no submissions.");
const doneIds = new Set((snap.evals ?? []).filter((e) => e.status === "done").map((e) => e.submissionId));
const picked = subs.filter((s) => doneIds.has(s.id)).sort((a, b) => a.id.localeCompare(b.id)).slice(0, n);
if (picked.length === 0) stop("no submission in the local lab data has a finished evaluation.");
const groqKeys = (process.env.GROQ_API_KEYS ?? process.env.GROQ_API_KEY ?? "").split(",").map((k) => k.trim()).filter(Boolean);
const models: ModelPort[] = [];
if (groqKeys.length) {
  const gm = process.env.REAMPLIFY_GROQ_MODEL ?? "qwen/qwen3.8-27b";
  models.push(new KeyRotatingModel({ keys: groqKeys, label: "groq", model: gm, maxInputChars: Number(process.env.REAMPLIFY_GROQ_MAX_INPUT_CHARS ?? 20000), build: (apiKey) => new OpenAICompatibleModel({ baseUrl: "https://api.groq.com/openai/v1", model: gm, apiKey, label: "groq" }) }));
}
for (const id of DEFAULT_BEDROCK_MODEL_IDS) models.push(new BedrockModel(id, process.env.AWS_REGION ?? "us-east-1"));
const chain = new FallbackChain(models);
try {
  await chain.generate({ system: "Reply with the single word ok.", user: "ping", maxTokens: 8 }, AbortSignal.timeout(30_000));
} catch (e) {
  stop(`the model ping failed (${e instanceof Error ? e.message.slice(0, 160) : String(e)}).`);
}
const search = process.env.TAVILY_API_KEY ? new TavilySearch({ apiKey: process.env.TAVILY_API_KEY }) : null;
console.log(`scoring ${picked.length} entries twice (search: ${search ? "tavily" : "off, so the search row is left out in both passes"})`);
async function pass(s: LabSubmission) {
  const model = new BudgetedModel(chain, { maxCalls: 60 });
  const repo = await readRepository(s.githubUrl);
  try {
    const report = await runLabEvaluation({ model, independentRecords: [], search, maxModelCalls: 60, now: new Date() }, s, repo);
    const d = composeLabDecision(report, s, [], new Date());
    return { score: d?.score ?? null, ranked: d?.ranked ?? false };
  } finally { await repo.handle?.cleanup().catch(() => undefined); }
}
const entries: StabilityEntry[] = [];
for (const s of picked) {
  try {
    const first = await pass(s), second = await pass(s);
    entries.push({ id: s.id, first, second });
    console.log(`${s.id.padEnd(14)} ${String(first.score ?? "-").padStart(4)} ${String(second.score ?? "-").padStart(4)}  ranked ${first.ranked ? "y" : "n"}/${second.ranked ? "y" : "n"}`);
  } catch (e) {
    console.log(`${s.id.padEnd(14)} failed: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}`);
  }
}
if (entries.length === 0) stop("every entry failed to score.");
const sp = spread(entries), fl = flipCount(entries), rs = rankedSpearman(entries);
const f = (v: number | null, d = 2) => (v === null ? "n/a" : v.toFixed(d));
console.log(`\nentries scored twice: ${entries.length} (the site row is left out: no probe history is read here)`);
console.log(`mean absolute difference: ${f(sp.meanAbsDiff)} points | largest: ${f(sp.maxAbsDiff, 0)} points (over ${sp.compared} entries with two scores)`);
console.log(`ranked/thin status flipped: ${fl.flipped} of ${fl.total} (${fl.share === null ? "n/a" : `${(fl.share * 100).toFixed(0)}%`})`);
console.log(`Spearman rank correlation among entries ranked in both passes: ${f(rs.rho, 3)} (n=${rs.n})`);
