// Queues a check on a ReAmplify server through the worker API (token from .env).
//   node scripts/probe-enqueue.mjs --api <url> site <address> [--task "..."] [--fresh]
//   node scripts/probe-enqueue.mjs --api <url> video <youtube-or-vimeo-link> --claims claims.json [--fresh]
//   node scripts/probe-enqueue.mjs --api <url> get <jobId>
import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const api = opt("api") ?? process.env.PROBES_API ?? "http://127.0.0.1:8787";
const token = /^PROBES_WORKER_TOKEN=(\S+)$/m.exec(readFileSync(".env", "utf8"))?.[1];
if (!token) { console.error("PROBES_WORKER_TOKEN missing from .env"); process.exit(1); }
const pos = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--") && !["--fresh"].includes(args[i - 1])));
const [kind, target] = pos;
const call = async (method, path, body) => { const r = await fetch(api + path, { method, headers: { "content-type": "application/json", "x-probes-token": token }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw new Error(`${r.status} ${j.error}`); return j; };
if (kind === "get") {
  const j = await call("GET", `/api/probes/jobs/${target}`);
  const { result, ...rest } = j;
  console.log(JSON.stringify({ ...rest, input: undefined, result: result ? { ...result, images: Object.keys(result.images ?? {}) } : null }, null, 2));
} else {
  const input = kind === "site" ? { url: target, ...(opt("task") ? { task: opt("task") } : {}) } : { url: target, claims: JSON.parse(readFileSync(opt("claims"), "utf8")) };
  const r = await call("POST", "/api/probes/jobs", { kind, dedupeKey: target, input, ...(args.includes("--fresh") ? { fresh: true } : {}) });
  console.log(r.job.id, r.reused ?? "new");
}
