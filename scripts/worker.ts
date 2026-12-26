// The check worker. Takes site and video jobs from ReAmplify's worker API, runs them, and reports the results. It holds no AWS credentials:
// the queue and the models are reached over HTTPS with the worker token. It stops after a quiet minute, so a cloud task costs nothing idle.
//   PROBES_API=https://reamplify.amplify.app PROBES_WORKER_TOKEN=... npm run worker
import { mkdtemp, rm } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { HttpJobQueue, RemoteModel, packResult, runSiteProbe, runVideoProbe, runWorker, type VideoClaim } from "@reamplify/probes";
try { process.loadEnvFile(".env"); } catch { /* no .env */ }
const baseUrl = process.env.PROBES_API, token = process.env.PROBES_WORKER_TOKEN;
if (!baseUrl || !token) { console.error("Set PROBES_API and PROBES_WORKER_TOKEN."); process.exit(2); }
const remote = { baseUrl, token };
const owner = `${hostname()}-${process.pid}`;
async function inTemp<T>(f: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "probe-"));
  try { return await f(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}
const stats = await runWorker({
  queue: new HttpJobQueue(remote), owner, leaseMs: 180_000, idleExitMs: Number(process.env.PROBES_IDLE_EXIT_MS ?? 60_000), maxJobs: Number(process.env.PROBES_MAX_JOBS ?? 50),
  log: (l) => console.log(new Date().toISOString(), l),
  handlers: {
    site: (input) => inTemp(async (dir) => {
      const i = input as { url: string; task?: string };
      const run = await runSiteProbe({ url: i.url, outDir: dir, ...(i.task ? { task: i.task, testers: { weak: new RemoteModel(remote, "weak"), strong: new RemoteModel(remote, "strong") } } : {}) });
      const shots = run.artifacts.filter((a) => a.kind === "screenshot").map((a) => a.id);
      return packResult(run, dir, ["desktop", "phone", ...shots.filter((s) => s !== "desktop" && s !== "phone")]);
    }),
    video: (input) => inTemp(async (dir) => {
      const i = input as { url: string; claims: VideoClaim[] };
      const run = await runVideoProbe({ url: i.url, claims: i.claims, outDir: dir, judge: new RemoteModel(remote, "video") });
      const cited = [...new Set(run.findings.flatMap((f) => f.observations.flatMap((o) => o.evidenceIds)).filter((id) => id.startsWith("f")))];
      return packResult(run, dir, cited);
    }),
  },
});
console.log(JSON.stringify({ owner, ...stats }));
