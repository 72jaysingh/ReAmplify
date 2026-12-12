import type { ProblemRecord } from "@reamplify/core";

const STOP = new Set(
  "a an the and or but if of to in on at by for with from is are was were be been it its this that these those as not no do does did have has had i we you they he she them their our your my so than then there into over under about can could should would will just very".split(
    " ",
  ),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export interface CorpusHit {
  record: ProblemRecord;
  score: number;
}

/** Keyword search (BM25) over imported records. Gives agents real sourced text to cite instead of letting them recall facts. */
export class Corpus {
  private readonly docs: { record: ProblemRecord; tf: Map<string, number>; len: number }[] = [];
  private readonly df = new Map<string, number>();
  private avgLen = 0;

  constructor(records: ProblemRecord[]) {
    for (const record of records) {
      const tokens = tokenize(`${record.title ?? ""} ${record.statement}`);
      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      this.docs.push({ record, tf, len: tokens.length });
    }
    this.avgLen = this.docs.length ? this.docs.reduce((s, d) => s + d.len, 0) / this.docs.length : 0;
  }

  get size(): number {
    return this.docs.length;
  }

  search(query: string, limit = 10, excludeId?: string): CorpusHit[] {
    const terms = Array.from(new Set(tokenize(query)));
    if (terms.length === 0 || this.docs.length === 0) return [];
    const k1 = 1.5;
    const b = 0.75;
    const N = this.docs.length;
    const hits: CorpusHit[] = [];
    for (const d of this.docs) {
      if (d.record.id === excludeId) continue;
      let score = 0;
      for (const t of terms) {
        const f = d.tf.get(t);
        if (!f) continue;
        const n = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / (this.avgLen || 1))));
      }
      if (score > 0) hits.push({ record: d.record, score });
    }
    return hits.sort((a, c) => c.score - a.score).slice(0, limit);
  }
}
