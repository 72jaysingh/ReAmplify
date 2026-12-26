import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { ModelCallError, ModelNotConfiguredError, type ModelPort, type ModelRequest, type ModelResponse } from "./model.js";

/** Amazon Bedrock through the Converse API. Credentials come from the standard AWS provider chain. */
export class BedrockModel implements ModelPort {
  readonly id: string;
  private readonly client: BedrockRuntimeClient;

  constructor(private readonly modelId: string, region = process.env.AWS_REGION ?? "us-east-1", client?: BedrockRuntimeClient) {
    this.id = `bedrock:${modelId}`;
    this.client = client ?? new BedrockRuntimeClient({ region });
  }

  async generate(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    try {
      const res = await this.client.send(
        new ConverseCommand({
          modelId: this.modelId,
          system: [{ text: request.system }],
          messages: [{ role: "user", content: [...(request.images ?? []).map((im) => ({ image: { format: im.format, source: { bytes: im.bytes } } })), { text: request.user }] }],
          inferenceConfig: { maxTokens: request.maxTokens ?? 2000, temperature: request.temperature ?? 0 },
        }),
        signal ? { abortSignal: signal } : undefined,
      );
      const text = (res.output?.message?.content ?? []).map((c) => ("text" in c && c.text ? c.text : "")).join("");
      if (!text) throw new ModelCallError("Empty response.", this.id);
      return {
        text,
        modelId: this.id,
        ...(res.usage?.inputTokens !== undefined ? { inputTokens: res.usage.inputTokens } : {}),
        ...(res.usage?.outputTokens !== undefined ? { outputTokens: res.usage.outputTokens } : {}),
      };
    } catch (e) {
      if (e instanceof ModelCallError) throw e;
      throw new ModelCallError(e instanceof Error ? e.message : String(e), this.id, e);
    }
  }
}

export interface OpenAICompatibleOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
  /** Shown in results as the model's name prefix, for example groq. Defaults to openai-compatible. */
  label?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Any server that speaks the OpenAI chat-completions protocol: a local Ollama or llama.cpp server, or a hosted free tier.
 * This is the "free alternative" slot in the fallback chain. It stays unconfigured until a base URL is supplied.
 */
export class OpenAICompatibleModel implements ModelPort {
  readonly id: string;
  constructor(private readonly o: OpenAICompatibleOptions) {
    this.id = `${o.label ?? "openai-compatible"}:${o.model}`;
  }

  async generate(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    if (request.images?.length) throw new ModelNotConfiguredError("This model reads text only, so it cannot judge images.");
    if (!this.o.baseUrl) throw new ModelNotConfiguredError("OpenAI-compatible model has no base URL.");
    const f = this.o.fetchImpl ?? fetch;
    let res: Response;
    try {
      res = await f(`${this.o.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(this.o.apiKey ? { authorization: `Bearer ${this.o.apiKey}` } : {}) },
        body: JSON.stringify({
          model: this.o.model,
          temperature: request.temperature ?? 0,
          max_tokens: request.maxTokens ?? 2000,
          messages: [
            { role: "system", content: request.system },
            { role: "user", content: request.user },
          ],
        }),
        ...(signal ? { signal } : {}),
      });
    } catch (e) {
      throw new ModelCallError(e instanceof Error ? e.message : String(e), this.id, e);
    }
    if (!res.ok) throw new ModelCallError(`HTTP ${res.status}`, this.id);
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content ?? "";
    if (!text) throw new ModelCallError("Empty response.", this.id);
    return {
      text,
      modelId: this.id,
      ...(json.usage?.prompt_tokens !== undefined ? { inputTokens: json.usage.prompt_tokens } : {}),
      ...(json.usage?.completion_tokens !== undefined ? { outputTokens: json.usage.completion_tokens } : {}),
    };
  }
}

/**
 * Bedrock models confirmed to respond for this AWS account on the day of testing (us-east-1).
 * Anthropic models are excluded until the account's Anthropic use-case form is submitted.
 * The order is a placeholder, not a quality ranking: nothing has been benchmarked yet.
 */
export const DEFAULT_BEDROCK_MODEL_IDS = ["us.amazon.nova-2-lite-v1:0", "us.amazon.nova-pro-v1:0", "us.amazon.nova-lite-v1:0"];

/** Test double. It returns scripted replies and records requests. It is NOT a model and must never be used outside tests. */
export class ScriptedModel implements ModelPort {
  readonly id = "scripted-test-model";
  readonly requests: ModelRequest[] = [];
  private i = 0;
  constructor(private readonly replies: (string | ((req: ModelRequest) => string) | Error)[]) {}

  async generate(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    const r = this.replies[Math.min(this.i++, this.replies.length - 1)];
    if (r === undefined) throw new ModelCallError("ScriptedModel has no replies.", this.id);
    if (r instanceof Error) throw r;
    return { text: typeof r === "function" ? r(request) : r, modelId: this.id };
  }
}
/**
 * Spreads calls over several API keys in turn. A key that is rate limited (HTTP 429) rests for a while, longer each time it fails again,
 * and the next key is tried. A key the provider rejects (401 or 403) rests for an hour. When every key is resting the call fails,
 * so a fallback chain can move on to the next model. Whether using several accounts is allowed is up to the provider's terms and the owner of the keys.
 */
export class KeyRotatingModel implements ModelPort {
  readonly id: string;
  private next = 0;
  private readonly rest: { until: number; strikes: number }[];
  constructor(private readonly o: { keys: string[]; build: (key: string) => ModelPort; label: string; model: string; restMs?: number; now?: () => number;
    /** A request longer than this many characters is refused at once, so a provider with a small request limit is not asked for something it will reject. */
    maxInputChars?: number }) {
    if (o.keys.length === 0) throw new ModelNotConfiguredError("No API keys were given.");
    this.id = `${o.label}:${o.model}`;
    this.rest = o.keys.map(() => ({ until: 0, strikes: 0 }));
  }
  /** How many keys are ready right now. */
  ready(): number {
    const t = (this.o.now ?? Date.now)();
    return this.rest.filter((r) => r.until <= t).length;
  }
  async generate(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    if (this.o.maxInputChars && request.system.length + request.user.length > this.o.maxInputChars) {
      throw new ModelCallError(`Request is longer than ${this.o.label} accepts (${this.o.maxInputChars} characters).`, this.id);
    }
    const n = this.o.keys.length;
    const start = this.next++ % n;
    let lastError: unknown;
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      const state = this.rest[i] as { until: number; strikes: number };
      const t = (this.o.now ?? Date.now)();
      if (state.until > t) continue;
      try {
        const res = await this.o.build(this.o.keys[i] as string).generate(request, signal);
        state.strikes = 0;
        return res;
      } catch (e) {
        lastError = e;
        const msg = e instanceof Error ? e.message : String(e);
        if (/HTTP 413/.test(msg)) throw e; // too large for this provider: another key will not help
        if (/HTTP 429/.test(msg)) {
          state.strikes++;
          state.until = t + Math.min((this.o.restMs ?? 60_000) * 2 ** (state.strikes - 1), 3_600_000);
        } else if (/HTTP 40[13]/.test(msg)) {
          state.until = t + 3_600_000;
        } else if (signal?.aborted) {
          throw e;
        }
        // any other failure: try the next key without resting this one
      }
    }
    throw new ModelCallError(lastError instanceof Error ? `Every key failed or is resting. Last error: ${lastError.message}` : "Every key is resting after rate limits.", this.id, lastError);
  }
}