export interface ModelRequest {
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  /** Images sent with the prompt, in order (video frames). Only models that read images accept them; a text-only model refuses, so a fallback chain moves on. */
  images?: { bytes: Uint8Array; format: "jpeg" | "png" }[];
}

export interface ModelResponse {
  text: string;
  modelId: string;
  inputTokens?: number;
  outputTokens?: number;
}

/** Anything that can turn a prompt into text. Providers sit behind this so a blocked or paid model can be swapped without touching the engine. */
export interface ModelPort {
  readonly id: string;
  generate(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse>;
}

/** The provider is missing credentials or configuration. Not retried. The chain moves to the next model. */
export class ModelNotConfiguredError extends Error {}

/** The provider call failed (access denied, throttled, outage, malformed reply). */
export class ModelCallError extends Error {
  constructor(message: string, readonly modelId: string, override readonly cause?: unknown) {
    super(message);
  }
}

export class BudgetExceededError extends Error {}

export interface Attempt {
  modelId: string;
  error: string;
}

export class AllModelsFailedError extends Error {
  constructor(readonly attempts: Attempt[]) {
    super(`All models failed: ${attempts.map((a) => `${a.modelId}: ${a.error}`).join(" | ")}`);
  }
}

/** Tries each model in order. Records which one answered, so a result can say exactly what produced it. */
export class FallbackChain implements ModelPort {
  readonly id: string;
  lastUsed: string | undefined;
  readonly failures: Attempt[] = [];

  constructor(private readonly models: ModelPort[]) {
    if (models.length === 0) throw new Error("FallbackChain needs at least one model.");
    this.id = `chain(${models.map((m) => m.id).join(" > ")})`;
  }

  async generate(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    const attempts: Attempt[] = [];
    for (const m of this.models) {
      try {
        const res = await m.generate(request, signal);
        this.lastUsed = res.modelId;
        return res;
      } catch (e) {
        if (signal?.aborted) throw e;
        const error = e instanceof Error ? e.message : String(e);
        attempts.push({ modelId: m.id, error });
        this.failures.push({ modelId: m.id, error });
      }
    }
    throw new AllModelsFailedError(attempts);
  }
}

export interface Budget {
  /** Hard cap on model calls for this run. */
  maxCalls: number;
  /** Hard cap on output tokens summed over the run, when the provider reports them. */
  maxOutputTokens?: number;
}

/** Stops a run that loops. A forgotten retry loop is the likeliest way to get a surprise cloud bill. */
export class BudgetedModel implements ModelPort {
  calls = 0;
  inputTokens = 0;
  outputTokens = 0;
  readonly id: string;

  constructor(private readonly inner: ModelPort, private readonly budget: Budget) {
    this.id = inner.id;
  }

  async generate(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    if (this.calls >= this.budget.maxCalls) {
      throw new BudgetExceededError(`Model call budget of ${this.budget.maxCalls} reached.`);
    }
    if (this.budget.maxOutputTokens !== undefined && this.outputTokens >= this.budget.maxOutputTokens) {
      throw new BudgetExceededError(`Output token budget of ${this.budget.maxOutputTokens} reached.`);
    }
    this.calls++;
    const res = await this.inner.generate(request, signal);
    this.inputTokens += res.inputTokens ?? 0;
    this.outputTokens += res.outputTokens ?? 0;
    return res;
  }
}
