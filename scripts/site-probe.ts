// The live-site check from the command line. Opens the address in headless Chromium; nothing is clicked or submitted.
//   npm run probe:site -- --url https://example.com [--out data/probes/site] [--task "what a visitor should be able to do" --testers]
// --testers runs the AI testers: weak = Nova Lite (text only), strong = Nova 2 Lite (sees the screen). Ids: REAMPLIFY_TESTER_WEAK/STRONG.
import { BedrockModel } from "@reamplify/agents";
import { runSiteProbe } from "@reamplify/probes";
try { process.loadEnvFile(".env"); } catch { /* no .env */ }
const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const url = arg("url");
if (!url) { console.error("Usage: --url <address> [--out <dir>]"); process.exit(2); }
const region = process.env.AWS_REGION ?? "us-east-1";
const testers = process.argv.includes("--testers") ? { weak: new BedrockModel(process.env.REAMPLIFY_TESTER_WEAK ?? "us.amazon.nova-lite-v1:0", region), strong: new BedrockModel(process.env.REAMPLIFY_TESTER_STRONG ?? "us.amazon.nova-2-lite-v1:0", region) } : undefined;
const run = await runSiteProbe({ url, outDir: arg("out") ?? "data/probes/site", ...(arg("task") ? { task: arg("task")! } : {}), ...(testers ? { testers } : {}) });
console.log(JSON.stringify({ status: run.status, reason: run.reason, coverage: run.coverage, metrics: run.metrics, models: run.modelsUsed, testerLogs: run.artifacts.filter((a) => a.id.startsWith("tester-")).map((a) => a.text), facts: run.facts?.map((f) => `${f.status.toUpperCase().padEnd(7)} ${f.label}: ${f.value}`) }, null, 2));
