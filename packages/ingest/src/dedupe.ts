import { sha256Hex, type ProblemRecord } from "@reamplify/core";

export function normalizeForDedupe(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    // Join hyphenated compounds so "e-mail" and "email" match.
    .replace(/(?<=\p{L})-(?=\p{L})/gu, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function shingles(text: string, n = 3): Set<string> {
  const words = normalizeForDedupe(text).split(" ").filter(Boolean);
  const out = new Set<string>();
  if (words.length === 0) return out;
  if (words.length < n) {
    out.add(words.join(" "));
    return out;
  }
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "));
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const s of small) if (large.has(s)) inter++;
  return inter / (a.size + b.size - inter);
}

export interface DedupeOptions {
  /**
   * Word-3-gram Jaccard similarity at or above which two statements are grouped.
   * 0.8 is an UNVALIDATED starting point. Tune it against a hand-labelled sample of real data before trusting it.
   */
  threshold?: number;
}

/**
 * Groups near-duplicate statements. Records are never deleted or merged: each keeps its own provenance
 * and receives a shared `duplicateGroupId`. Records with no duplicate get no group id.
 * Lexical only: it will not group the same problem phrased in different words.
 */
export async function groupDuplicates(records: ProblemRecord[], options: DedupeOptions = {}): Promise<ProblemRecord[]> {
  const threshold = options.threshold ?? 0.8;
  const sets = records.map((r) => shingles(r.statement));
  const parent = records.map((_, i) => i);
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r] as number;
    while (parent[x] !== r) {
      const next = parent[x] as number;
      parent[x] = r;
      x = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };

  // Inverted index so only records sharing at least one shingle are compared.
  const index = new Map<string, number[]>();
  sets.forEach((s, i) => {
    for (const sh of s) {
      const list = index.get(sh);
      if (list) list.push(i);
      else index.set(sh, [i]);
    }
  });
  const seen = new Set<string>();
  for (const list of index.values()) {
    if (list.length < 2) continue;
    for (let x = 0; x < list.length; x++) {
      for (let y = x + 1; y < list.length; y++) {
        const a = list[x] as number;
        const b = list[y] as number;
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (jaccard(sets[a] as Set<string>, sets[b] as Set<string>) >= threshold) union(a, b);
      }
    }
  }

  const members = new Map<number, number[]>();
  records.forEach((_, i) => {
    const root = find(i);
    const list = members.get(root);
    if (list) list.push(i);
    else members.set(root, [i]);
  });
  const groupIds = new Map<number, string>();
  for (const [root, list] of members) {
    if (list.length < 2) continue;
    const ids = list.map((i) => (records[i] as ProblemRecord).id).sort();
    groupIds.set(root, `dup_${(await sha256Hex(ids.join("|"))).slice(0, 12)}`);
  }
  return records.map((r, i) => {
    const g = groupIds.get(find(i));
    return g ? { ...r, duplicateGroupId: g } : { ...r, duplicateGroupId: undefined };
  });
}
