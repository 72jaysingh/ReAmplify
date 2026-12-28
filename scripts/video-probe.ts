// The video check from the command line (Milestone 1 of Video-Engine.md). No cloud resources are created.
//   npm run probe:video -- --video demo.mp4 --claims claims.json [--captions demo.vtt] [--out data/probes/demo] [--model rules|nova]
//   npm run probe:video -- --url https://www.youtube.com/watch?v=... --claims claims.json
// claims.json: [{"id":"c1","text":"Users can upload an invoice and see its total"}]
import { readFile } from "node:fs/promises";
import { BedrockModel } from "@reamplify/agents";
import { runVideoProbe, type VideoClaim } from "@reamplify/probes";
try { process.loadEnvFile(".env"); } catch { /* no .env */ }
const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const claimsFile = arg("claims");
if (!claimsFile || (!arg("video") && !arg("url"))) { console.error("Usage: --video <file> | --url <link>, --claims <file.json> [--captions <vtt|srt>] [--out <dir>] [--model rules|nova]"); process.exit(2); }
const claims = JSON.parse(await readFile(claimsFile, "utf8")) as VideoClaim[];
const which = arg("model") ?? "rules";
// Nova Lite reads images (owner's design: Amazon-owned models only). The id can be changed with REAMPLIFY_VIDEO_MODEL.
const judge = which === "nova" ? new BedrockModel(process.env.REAMPLIFY_VIDEO_MODEL ?? "us.amazon.nova-2-lite-v1:0", process.env.AWS_REGION ?? "us-east-1") : "rules";
const run = await runVideoProbe({ ...(arg("video") ? { file: arg("video")! } : { url: arg("url")! }), ...(arg("captions") ? { captions: arg("captions")! } : {}), claims, outDir: arg("out") ?? "data/probes/latest", judge });
console.log(JSON.stringify({ status: run.status, reason: run.reason, coverage: run.coverage, metrics: run.metrics, warnings: run.warnings, findings: run.findings.map((f) => ({ claim: f.claim, detail: f.detail, status: f.status, cites: f.observations.flatMap((o) => o.evidenceIds), limitations: f.limitations })) }, null, 2));
