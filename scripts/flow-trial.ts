// Local trial of the flow tester on real Live Lab entries. Uses the local AWS credentials and Amazon Nova models only.
//   npm run probe:flow -- <submission id> [<submission id> ...] [--out data/probes/trial] [--api https://reamplify.amplify.app]
// For each id it reads liveUrl (first web link), description and githubUrl from the public Lab API, runs runSiteProbe with the flow,
// writes the evidence to <out>/<id>, and prints one JSON line per app. Weak = Nova Lite, strong = Nova 2 Lite (the server defaults).
// Never prints credentials, tokens or the sign-up password: the flow does not record the password and this script prints only fields listed below.
import { firstWebLink } from "@reamplify/ingest";
import { BedrockModel, type ModelPort, type ModelRequest } from "@reamplify/agents";
import { runSiteProbe } from "@reamplify/probes";
try { process.loadEnvFile(".env"); } catch { /* no .env */ }
const argv = process.argv.slice(2);
const opt = (n: string): string | undefined => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const api = (opt("api") ?? "https://reamplify.amplify.app").replace(/\/$/, "");
const out = opt("out") ?? "data/probes/trial";
const skip = new Set<number>(); ["api", "out"].forEach((n) => { const i = argv.indexOf(`--${n}`); if (i >= 0) { skip.add(i); skip.add(i + 1); } });
const ids = argv.filter((_, i) => !skip.has(i) && !argv[i]!.startsWith("--"));
if (!ids.length) { console.error("Usage: npm run probe:flow -- <submission id> [...] [--out dir] [--api url]"); process.exit(2); }
const region = process.env.AWS_REGION ?? "us-east-1";
const WEAK = "us.amazon.nova-lite-v1:0";
const STRONG = "us.amazon.nova-2-lite-v1:0";
/** Counts calls and tokens per model, so the cost estimate uses measured numbers. */
class Counting implements ModelPort {
  calls = 0; inputTokens = 0; outputTokens = 0;
  constructor(private readonly inner: BedrockModel) {}
  get id(): string { return this.inner.id; }
  async generate(req: ModelRequest, signal?: AbortSignal) {
    this.calls += 1;
    const res = await this.inner.generate(req, signal);
    this.inputTokens += res.inputTokens ?? 0; this.outputTokens += res.outputTokens ?? 0;
    return res;
  }
}
interface Detail { submission: { id: string; title: string; liveUrl: string | null; githubUrl: string | null; description: string } }
for (const id of ids) {
  const t = performance.now();
  const line: Record<string, unknown> = { id };
  try {
    const res = await fetch(`${api}/api/lab/submissions/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`Lab API answered ${res.status}`);
    const s = ((await res.json()) as Detail).submission;
    const url = firstWebLink(s.liveUrl);
    line.title = s.title; line.url = url;
    if (!url) { line.outcome = "no live link"; console.log(JSON.stringify(line)); continue; }
    const weak = new Counting(new BedrockModel(WEAK, region)); const strong = new Counting(new BedrockModel(STRONG, region));
    const run = await runSiteProbe({ url, outDir: `${out}/${id}`, flow: { writeUp: s.description.slice(0, 12000), repoUrl: s.githubUrl, models: { weak, strong } } });
    const fact = (k: string) => run.facts?.find((f) => f.id === k);
    const backend = run.artifacts.find((a) => a.id === "flow-backend")?.text ?? "";
    const calls = backend.split("\n").slice(1).filter((l) => l && l !== "no calls").length;
    Object.assign(line, {
      status: run.status, reason: run.reason ?? null, loads: fact("loads")?.status ?? null,
      outcome: { wall: fact("wall")?.status ?? null, flow: fact("flow")?.status ?? null, backend: fact("flow-backend")?.status ?? null },
      reason_flow: fact("flow")?.value ?? run.coverage.flow ?? null, reason_wall: fact("wall")?.value ?? null, coverage_flow: run.coverage.flow ?? null,
      steps: run.metrics.flowSteps ?? null, backendCalls: calls, modelCalls: run.metrics.flowModelCalls ?? null, seconds: run.metrics.flowSeconds ?? null,
      tokens: { weak: { calls: weak.calls, in: weak.inputTokens, out: weak.outputTokens }, strong: { calls: strong.calls, in: strong.inputTokens, out: strong.outputTokens } },
      totalSeconds: Math.round((performance.now() - t) / 1000),
    });
  } catch (e) { line.outcome = "trial error"; line.error = e instanceof Error ? e.message : String(e); line.totalSeconds = Math.round((performance.now() - t) / 1000); }
  console.log(JSON.stringify(line));
}
