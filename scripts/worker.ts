// The check worker. Takes site and video jobs from ReAmplify's worker API, runs them, and reports the results. It holds no AWS credentials:
// the queue and the models are reached over HTTPS with the worker token. It stops after a quiet minute, so a cloud task costs nothing idle.
//   PROBES_API=https://reamplify.amplify.app PROBES_WORKER_TOKEN=... npm run worker
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
      const i = input as { url: string; task?: string; writeUp?: string; repoUrl?: string | null };
      // writeUp present: the flow tester (main task, login or sign-up, backend). Only a url: the plain page check, as before.
      const flow = typeof i.writeUp === "string" ? { writeUp: i.writeUp, repoUrl: i.repoUrl ?? null, models: { weak: new RemoteModel(remote, "weak"), strong: new RemoteModel(remote, "strong") } } : undefined;
      const run = await runSiteProbe({ url: i.url, outDir: dir, ...(i.task ? { task: i.task, testers: { weak: new RemoteModel(remote, "weak"), strong: new RemoteModel(remote, "strong") } } : {}), ...(flow ? { flow } : {}) });
      // desktop and phone first, then the flow screenshots in the order taken (the 3.5 MB budget in packResult drops what does not fit)
      const shots = run.artifacts.filter((a) => a.kind === "screenshot").map((a) => a.id);
      return packResult(run, dir, ["desktop", "phone", ...shots.filter((s) => s !== "desktop" && s !== "phone")]);
    }),
    video: (input) => inTemp(async (dir) => {
      const i = input as { url: string; claims: VideoClaim[] };
      // The YouTube cookies, if the operator stored any: fetched for this job only, written to a private temp file, removed with the folder.
      let cookiesFile: string | undefined;
      if (/youtu\.?be/i.test(i.url)) {
        const r = await fetch(`${baseUrl}/api/probes/secrets/youtube-cookies`, { headers: { "x-probes-token": token! } });
        if (r.ok) { cookiesFile = join(dir, "yt-cookies.txt"); await writeFile(cookiesFile, ((await r.json()) as { text: string }).text, { mode: 0o600 }); }
      }
      const run = await runVideoProbe({ url: i.url, claims: i.claims, outDir: dir, judge: new RemoteModel(remote, "video"), ...(cookiesFile ? { cookiesFile } : {}) });
      const cited = [...new Set(run.findings.flatMap((f) => f.observations.flatMap((o) => o.evidenceIds)).filter((id) => id.startsWith("f")))];
      return packResult(run, dir, cited);
    }),
  },
});
console.log(JSON.stringify({ owner, ...stats }));
