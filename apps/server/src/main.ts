import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { BedrockModel, DEFAULT_BEDROCK_MODEL_IDS, FallbackChain, OpenAICompatibleModel, type ModelPort } from "@reamplify/agents";
import { createApp } from "./app.js";
import { FileStore } from "./store.js";

const port = Number(process.env.PORT ?? 8787);
const dataDir = resolve(process.env.REAMPLIFY_DATA_DIR ?? "data/store");

// Model chain: Bedrock models first, then an optional OpenAI-compatible server (a free or local model) if REAMPLIFY_OPENAI_BASE_URL is set.
function buildModel(): ModelPort | null {
  if (process.env.REAMPLIFY_DISABLE_MODEL === "1") return null;
  const ids = (process.env.REAMPLIFY_BEDROCK_MODELS ?? DEFAULT_BEDROCK_MODEL_IDS.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
  const models: ModelPort[] = ids.map((id) => new BedrockModel(id, process.env.AWS_REGION ?? "us-east-1"));
  if (process.env.REAMPLIFY_OPENAI_BASE_URL) {
    models.push(new OpenAICompatibleModel({ baseUrl: process.env.REAMPLIFY_OPENAI_BASE_URL, model: process.env.REAMPLIFY_OPENAI_MODEL ?? "default", ...(process.env.REAMPLIFY_OPENAI_API_KEY ? { apiKey: process.env.REAMPLIFY_OPENAI_API_KEY } : {}) }));
  }
  return models.length ? new FallbackChain(models) : null;
}

const api = createApp({ store: new FileStore(dataDir), model: buildModel() });
const root = new Hono();
root.route("/", api);

// Serve the built web app when it exists (npm run build -w @reamplify/web). In development Vite serves it and proxies /api here.
const dist = resolve("apps/web/dist");
if (existsSync(dist)) {
  root.use("/*", serveStatic({ root: "apps/web/dist" }));
  root.get("*", serveStatic({ path: "apps/web/dist/index.html" }));
}

// Bind to loopback only. Local mode has no sign-in.
serve({ fetch: root.fetch, port, hostname: "127.0.0.1" }, (info) => {
  console.log(`ReAmplify local server on http://127.0.0.1:${info.port}  data: ${dataDir}`);
});
