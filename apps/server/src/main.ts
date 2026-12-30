import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { BedrockModel, DEFAULT_BEDROCK_MODEL_IDS, FallbackChain, KeyRotatingModel, OpenAICompatibleModel, KeyRotatingSearch, ResilientModel, TavilySearch, type ModelPort } from "@reamplify/agents";
import { fetchCrossref } from "@reamplify/ingest";
import { createApp } from "./app.js";
import { setupLab } from "./lab/setup.js";
import { MemoryJobQueue } from "@reamplify/probes/jobs";
import { PostgresJobQueue } from "./probes/pgJobs.js";
import { MemorySecretRows, PostgresSecretRows, SecretStore } from "./probes/secrets.js";
import { securityHeaders } from "./security.js";
import { PostgresStore, countUse } from "./pgstore.js";
import { FileCorpus, PostgresCorpus } from "./library.js";
import { FileStore, type Store } from "./store.js";
import type { Pool } from "pg";

// Load .env from the working directory if it exists (git-ignored). Real environment variables take precedence.
try {
  process.loadEnvFile(".env");
} catch {
  // no .env file: use the environment as it is
}

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";
const dataDir = resolve(process.env.REAMPLIFY_DATA_DIR ?? "data/store");

// Model chain: Bedrock models first, then an optional OpenAI-compatible server (a free or local model) if REAMPLIFY_OPENAI_BASE_URL is set.
function buildModel(): ModelPort | null {
  if (process.env.REAMPLIFY_DISABLE_MODEL === "1") return null;
  const ids = (process.env.REAMPLIFY_BEDROCK_MODELS ?? DEFAULT_BEDROCK_MODEL_IDS.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
  const models: ModelPort[] = [];
  // Groq first when keys are set (its free tier has daily limits, so a refused or failed call falls through to Bedrock).
  // GROQ_API_KEYS takes several keys, comma separated, used in turn. GROQ_API_KEY takes one.
  const groqKeys = (process.env.GROQ_API_KEYS ?? process.env.GROQ_API_KEY ?? "").split(",").map((k) => k.trim()).filter(Boolean);
  if (groqKeys.length > 0) {
    // Checked 2026-12-14 against the live model list: llama-3.3-70b-versatile no longer exists. The free tier allows about 7,000 input tokens per request and 8,000 per minute per organisation.
    const gm = process.env.REAMPLIFY_GROQ_MODEL ?? "qwen/qwen3.8-27b";
    models.push(new KeyRotatingModel({ keys: groqKeys, label: "groq", model: gm, maxInputChars: Number(process.env.REAMPLIFY_GROQ_MAX_INPUT_CHARS ?? 20000), build: (apiKey) => new OpenAICompatibleModel({ baseUrl: "https://api.groq.com/openai/v1", model: gm, apiKey, label: "groq" }) }));
  }
  // Each Bedrock model keeps under its own requests-per-minute quota and waits and retries when throttled (BEDROCK_RPM, BEDROCK_MAX_CONCURRENT).
  for (const id of ids) models.push(new ResilientModel(new BedrockModel(id, process.env.AWS_REGION ?? "us-east-1"), { maxPerMinute: Number(process.env.BEDROCK_RPM ?? 150), maxConcurrent: Number(process.env.BEDROCK_MAX_CONCURRENT ?? 6) }));
  if (process.env.REAMPLIFY_OPENAI_BASE_URL) {
    models.push(new OpenAICompatibleModel({ baseUrl: process.env.REAMPLIFY_OPENAI_BASE_URL, model: process.env.REAMPLIFY_OPENAI_MODEL ?? "default", ...(process.env.REAMPLIFY_OPENAI_API_KEY ? { apiKey: process.env.REAMPLIFY_OPENAI_API_KEY } : {}) }));
  }
  return models.length ? new FallbackChain(models) : null;
}

// Web search: Tavily with the key from TAVILY_API_KEY, or Tavily's keyless mode (rate-limited) when there is no key.
// Set REAMPLIFY_DISABLE_SEARCH=1 to turn it off. A request must still ask for it.
// TAVILY_API_KEYS takes several keys, comma separated, used in turn; a key that runs out of credits is set aside.
const tavilyKeys = (process.env.TAVILY_API_KEYS ?? process.env.TAVILY_API_KEY ?? "").split(",").map((k) => k.trim()).filter(Boolean);
const search = process.env.REAMPLIFY_DISABLE_SEARCH === "1" ? null
  : tavilyKeys.length > 1 ? new KeyRotatingSearch(tavilyKeys, { build: (apiKey) => new TavilySearch({ apiKey }) })
  : new TavilySearch(tavilyKeys[0] ? { apiKey: tavilyKeys[0] } : {});

// Hosted mode (HOST is set by the hosting service): data lives in the app's Postgres database and survives restarts and redeploys.
// There is no sign-in. A browser holds a random workspace id, and every query is scoped by it. Model-backed actions have daily limits.
const hosted = Boolean(process.env.HOST);
let poolCache: { pool: Pool; at: number } | null = null;
/** The database login is a short-lived token, so the pool is rebuilt before it can expire. */
async function getPool(): Promise<Pool> {
  if (poolCache && Date.now() - poolCache.at < 20 * 60_000) return poolCache.pool;
  const { createDatabaseConnector } = await import("@aws-amplifygen3/db-js");
  const pg = (await import("pg")).default;
  // The database can be slow to answer while it scales up after a quiet spell. Try three times, a little longer each time, before giving up.
  let pool: Pool | null = null;
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3 && !pool; attempt++) {
    try {
      const candidate = new pg.Pool({ ...(await createDatabaseConnector().pgConfig()), max: 4, connectionTimeoutMillis: 8_000 } as never);
      await candidate.query("select 1");
      pool = candidate;
    } catch (e) {
      lastError = e;
      console.error(`Database connection attempt ${attempt} failed: ${e instanceof Error ? e.message : String(e)}`);
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }
  if (!pool) throw new Error(`database connection failed after 3 attempts: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
  const old = poolCache?.pool;
  poolCache = { pool, at: Date.now() };
  if (old) setTimeout(() => void old.end().catch(() => undefined), 60_000);
  return pool;
}
const WORKSPACE = /^ws_[A-Za-z0-9]{22,48}$/;
const workspaceOf = (c: { req: { header(n: string): string | undefined } }) => {
  const h = c.req.header("x-reamplify-workspace");
  return h && WORKSPACE.test(h) ? h : null;
};
const store: Store = hosted ? new PostgresStore(getPool) : new FileStore(dataDir);
const corpus = hosted ? new PostgresCorpus(getPool) : new FileCorpus(resolve(dataDir, "library", "corpus.json"));
const appModel = buildModel();
const probeQueue = hosted ? new PostgresJobQueue(getPool) : new MemoryJobQueue();
// One queue instance shared by the Lab (site-check history, enqueue) and the check workers' API.
const lab = setupLab({ hosted, getPool, dataFile: resolve(dataDir, "lab.json"), model: appModel, corpus, queue: probeQueue, search });
// The check workers' API. Models by role; the worker never names a model id. Amazon Nova only (owner's rule).
const probeRegion = process.env.AWS_REGION ?? "us-east-1";
const probes = {
  queue: probeQueue,
  ...(process.env.PROBES_WORKER_TOKEN ? { token: process.env.PROBES_WORKER_TOKEN } : {}),
  models: process.env.REAMPLIFY_DISABLE_MODEL === "1" ? {} : {
    // Only models the app's pinned Bedrock integrations allow (Nova 2 Lite, Nova Lite, Nova Pro); one more integration would exceed
    // the 2,048-character session policy limit (measured 2,181 on 2026-12-27). Weak = Nova Lite reading text; strong = Nova 2 Lite with the screen.
    weak: new BedrockModel(process.env.PROBES_MODEL_WEAK ?? "us.amazon.nova-lite-v1:0", probeRegion),
    strong: new BedrockModel(process.env.PROBES_MODEL_STRONG ?? "us.amazon.nova-2-lite-v1:0", probeRegion),
    video: new BedrockModel(process.env.PROBES_MODEL_VIDEO ?? "us.amazon.nova-2-lite-v1:0", probeRegion),
  },
};
// The workers' secrets (the YouTube cookies). Off unless PROBES_SECRETS_KEY is set; managed on the Operator page with OPERATOR_TOKEN.
const secrets = process.env.PROBES_SECRETS_KEY ? new SecretStore(hosted ? new PostgresSecretRows(getPool) : new MemorySecretRows(), process.env.PROBES_SECRETS_KEY) : null;
const api = createApp({
  lab,
  probes,
  admin: { secrets, ...(process.env.OPERATOR_TOKEN ? { operatorToken: process.env.OPERATOR_TOKEN } : {}), ...(process.env.PROBES_WORKER_TOKEN ? { workerToken: process.env.PROBES_WORKER_TOKEN } : {}) },
  allowedHosts: hosted ? null : undefined,
  mode: hosted ? "hosted" : "local",
  ...(hosted ? { limitDemo: async (c: { req: { header(n: string): string | undefined } }, kind: "investigate" | "evaluate") => {
    // A program with no browser: no workspace, no cookie. Limited by address and by a separate daily total, so it cannot drain the budget.
    const ip = (c.req.header("x-forwarded-for") ?? "").split(",")[0]?.trim().slice(0, 64) || "unknown";
    const pool = await getPool();
    const mine = await countUse(pool, `demo-ip-${kind}`, ip, Number(process.env.REAMPLIFY_DAILY_DEMO_PER_IP ?? 5));
    if (!mine.allowed) return { error: "This address has used its daily runs of this demo endpoint. Try again tomorrow, or use the app in a browser.", code: "daily_limit_ip" };
    const all = await countUse(pool, `demo-global-${kind}`, "all", Number(process.env.REAMPLIFY_DAILY_DEMO_GLOBAL ?? 100));
    if (!all.allowed) return { error: "This demo endpoint has reached its daily total. Try again tomorrow.", code: "daily_limit_global" };
    return null;
  } } : {}),
  ...(process.env.REAMPLIFY_JOB_WAIT_MS ? { jobWaitMs: Number(process.env.REAMPLIFY_JOB_WAIT_MS) } : {}),
  store,
  corpus,
  ...(process.env.COLLECT_TOKEN ? { collectToken: process.env.COLLECT_TOKEN } : {}),
  collectKeys: { ...(process.env.STACKEXCHANGE_KEY ? { stackexchangeKey: process.env.STACKEXCHANGE_KEY } : {}), ...(process.env.GITHUB_TOKEN ? { githubToken: process.env.GITHUB_TOKEN } : {}) },
  ...(hosted ? { resolveOrg: (c) => workspaceOf(c) ?? "anonymous" } : {}),
  // Crossref puts callers that give a contact address in its "polite pool" (github.com/CrossRef/rest-api-doc, Etiquette). Optional.
  ...(process.env.CROSSREF_MAILTO ? { fetchPublications: (q: string) => fetchCrossref({ query: q, mailto: process.env.CROSSREF_MAILTO!, signal: AbortSignal.timeout(15_000) }) } : {}),
  model: appModel, search, searchLabel: search ? `tavily (${search.mode})` : "not configured",
});
const root = new Hono();
// TEMPORARY, preview only: measures where the hosting service cuts off a slow response. Removed after the measurement.
root.use("*", securityHeaders());
if (hosted) {
  const perWorkspace = Number(process.env.REAMPLIFY_DAILY_AI_PER_WORKSPACE ?? 5);
  const global = Number(process.env.REAMPLIFY_DAILY_AI_GLOBAL ?? 300);
  root.use("/api/*", async (c, next) => {
    const method = c.req.method;
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
    // Demo runs are counted inside the app, after a repeated request has been matched to its job, so a retry does not use up a run.
    if (c.req.path === "/api/demo/investigate" || c.req.path === "/api/demo/evaluate") return next();
    if (c.req.path === "/api/library/collect") return next();
    // The Live Lab is shared by every visitor and has its own limits (lab/setup.ts).
    if (c.req.path.startsWith("/api/lab/")) return next();
    // The check workers have their own token (PROBES_WORKER_TOKEN) and no browser workspace.
    if (c.req.path.startsWith("/api/probes/") || c.req.path.startsWith("/api/admin/")) return next();
    const ws = workspaceOf(c);
    if (!ws) return c.json({ error: "Your browser has no workspace yet. Reload the page, make sure the browser allows local storage, then try again.", code: "workspace_required" }, 400);
    if (method === "POST" && /^\/api\/(problems\/[^/]+\/investigate|submissions\/[^/]+\/evaluate)$|^\/api\/sample\/evaluation$/.test(c.req.path)) {
      const pool = await getPool();
      const mine = await countUse(pool, "ai-workspace", ws, perWorkspace);
      if (!mine.allowed) return c.json({ error: `This demo allows ${perWorkspace} model-backed runs per workspace per day, and you have used them. Try again tomorrow.`, code: "daily_limit" }, 429);
      const all = await countUse(pool, "ai-global", "all", global);
      if (!all.allowed) return c.json({ error: "The demo has reached its daily limit for model-backed runs. Try again tomorrow.", code: "daily_limit_global" }, 429);
    }
    return next();
  });
}
root.route("/", api);

// Local mode serves the built web app itself (npm run build:web). Hosted, the hosting adapter serves the static files, so this block is skipped.
// The folder comes from a variable on purpose: the hosting adapter's dependency tracer must not treat the web bundle as server code.
const webDir = process.env.REAMPLIFY_WEB_DIR ?? ["apps", "web", "dist"].join("/");
if (!hosted && existsSync(resolve(webDir))) {
  // A path such as /sample is served from sample/index.html when the build pre-rendered that page.
  root.use("/*", serveStatic({ root: webDir, rewriteRequestPath: (p) => (!/\.[a-z0-9]+$/i.test(p) && existsSync(resolve(webDir, `.${p}`, "index.html")) ? `${p.replace(/\/$/, "")}/index.html` : p) }));
  root.get("*", serveStatic({ path: `${webDir}/index.html` }));
}
// Bind to loopback only. Local mode has no sign-in.
serve({ fetch: root.fetch, port, hostname: host }, (info) => {
  console.log(`ReAmplify server on http://${host}:${info.port}  data: ${hosted ? "Postgres" : dataDir}`);
});
