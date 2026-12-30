import { ModelNotConfiguredError, type ModelPort, type ModelRequest, type ModelResponse } from "./model.js";
import { SearchError } from "./search.js";
import type { WebSearchPort, SearchResult } from "./sources.js";
/**
 * Two wrappers that make a long run safe against the limits of the services it calls.
 *
 * ResilientModel keeps calls under a requests-per-minute and a concurrency ceiling, and waits and tries again when the provider says it is
 * throttled or briefly down. Without it, a throttled call surfaced as "the model found nothing" and the row was lost.
 * KeyRotatingSearch holds several search keys and moves to the next when one runs out of credits or is refused.
 */
export const TRANSIENT = /throttl|too many requests|rate.?limit|\b429\b|\b500\b|\b502\b|\b503\b|\b504\b|service ?unavailable|internal ?server|overloaded|timed? ?out|timeout|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|ModelStreamError|ServiceQuotaExceeded/i;
export interface ResilienceOptions {
  /** At most this many calls in flight at once. Default 6. */
  maxConcurrent?: number;
  /** At most this many calls started in any 60 seconds. Default 150. */
  maxPerMinute?: number;
  /** Tries after the first one, for a throttled or briefly failing call. Default 5. */
  retries?: number;
  /** First wait before a retry. It doubles each time, with jitter. Default 1500 ms. */
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  random?: () => number;
}
const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export class ResilientModel implements ModelPort {
  readonly id: string;
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly started: number[] = [];
  private readonly o: Required<ResilienceOptions>;
  /** How many retries were needed, for the run's report. */
  retried = 0;
  constructor(private readonly inner: ModelPort, o: ResilienceOptions = {}) {
    this.id = inner.id;
    this.o = { maxConcurrent: o.maxConcurrent ?? 6, maxPerMinute: o.maxPerMinute ?? 150, retries: o.retries ?? 5, baseDelayMs: o.baseDelayMs ?? 1500, sleep: o.sleep ?? realSleep, now: o.now ?? Date.now, random: o.random ?? Math.random };
  }
  private async slot(): Promise<void> {
    if (this.active < this.o.maxConcurrent) { this.active++; return; }
    await new Promise<void>((r) => this.waiting.push(r));
  }
  private free(): void {
    const next = this.waiting.shift();
    if (next) next(); else this.active--;
  }
  /** Waits until fewer than maxPerMinute calls started in the last 60 seconds. */
  private async pace(): Promise<void> {
    for (;;) {
      const t = this.o.now();
      while (this.started.length && t - this.started[0]! >= 60_000) this.started.shift();
      if (this.started.length < this.o.maxPerMinute) { this.started.push(t); return; }
      await this.o.sleep(Math.max(50, 60_000 - (t - this.started[0]!)));
    }
  }
  async generate(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    await this.slot();
    try {
      for (let attempt = 0; ; attempt++) {
        await this.pace();
        try {
          return await this.inner.generate(request, signal);
        } catch (e) {
          if (signal?.aborted || e instanceof ModelNotConfiguredError) throw e;
          const msg = e instanceof Error ? e.message : String(e);
          if (attempt >= this.o.retries || !TRANSIENT.test(msg)) throw e;
          this.retried++;
          await this.o.sleep(this.o.baseDelayMs * 2 ** attempt * (0.75 + 0.5 * this.o.random()));
        }
      }
    } finally {
      this.free();
    }
  }
}
/** Errors that mean this key cannot be used now: credits used up, rate limited, or refused. */
const KEY_SPENT = /\b(432|429|402|401|403)\b|limit reached|quota|credits|rejected the credentials/i;
export class KeyRotatingSearch implements WebSearchPort {
  readonly mode: "keyed" | "keyless" = "keyed";
  private readonly spentUntil: number[];
  private readonly engines: WebSearchPort[];
  private next = 0;
  constructor(keys: string[], private readonly o: { build: (key: string) => WebSearchPort; cooldownMs?: number; now?: () => number }) {
    if (keys.length === 0) throw new Error("KeyRotatingSearch needs at least one key.");
    this.engines = keys.map((k) => o.build(k));
    this.spentUntil = keys.map(() => 0);
  }
  get size(): number { return this.engines.length; }
  /** Keys that can be tried now. */
  get available(): number { const t = (this.o.now ?? Date.now)(); return this.spentUntil.filter((u) => t >= u).length; }
  async search(query: string, limit?: number): Promise<SearchResult[]> {
    const now = this.o.now ?? Date.now;
    const n = this.engines.length;
    const start = this.next++ % n;
    let last = "";
    for (let i = 0; i < n; i++) {
      const k = (start + i) % n;
      if (now() < this.spentUntil[k]!) continue;
      try {
        return await this.engines[k]!.search(query, limit);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!KEY_SPENT.test(msg)) throw e;
        this.spentUntil[k] = now() + (this.o.cooldownMs ?? 6 * 3_600_000);
        last = msg;
      }
    }
    throw new SearchError(`Web search limit reached on all ${n} key(s)${last ? ` (${last.slice(0, 120)})` : ""}.`);
  }
}
