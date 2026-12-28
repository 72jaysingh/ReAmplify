import type { ChangeEvent, StoredFrame } from "./frames.js";
import type { TextSpan } from "./text.js";
import type { EvidenceIndex } from "./store.js";

export interface VideoClaim { id: string; text: string; source?: string }
export interface Retrieved { claimId: string; frameIds: string[]; spanIds: string[]; method: string[] }

const STOP = new Set("a an and are as at be by can its it for from has have how in into is it its of on or our that the their this to we with you your will which when what using use uses used app user users".split(" "));
export const claimWords = (text: string) => [...new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !STOP.has(w)))];

/** Reciprocal rank fusion: a frame high in several lists beats one that tops a single list. k = 60 is the usual constant. */
export function fuse(lists: string[][], k = 60): Map<string, number> {
  const s = new Map<string, number>();
  for (const l of lists) l.forEach((id, i) => s.set(id, (s.get(id) ?? 0) + 1 / (k + i + 1)));
  return s;
}

/**
 * Picks, for each claim, up to `perClaim` frames that most likely show it, in time order, with the frame before each change kept next to
 * the frame after it. Speech only points to where to look: a frame is still needed to show anything. Across the video at most `cap`
 * distinct images are kept, shared between claims, and every claim keeps at least its best frame.
 */
export function retrieve(index: EvidenceIndex, claims: VideoClaim[], frames: StoredFrame[], spans: TextSpan[], events: ChangeEvent[], o: { perClaim?: number; cap?: number } = {}): Retrieved[] {
  const perClaim = o.perClaim ?? 6, cap = o.cap ?? 12;
  const spanById = new Map(spans.map((s) => [s.id, s]));
  const imageOf = (f: StoredFrame) => f.sameAs ?? f.id;
  const nearest = (t: number, after = 0, n = 2) => frames.filter((f) => f.timeMs >= t - 3000 && f.timeMs <= t + after).sort((a, b) => Math.abs(a.timeMs - t) - Math.abs(b.timeMs - t)).slice(0, n).map((f) => f.id);
  const per = claims.map((c) => {
    const hits = index.search(claimWords(c.text)).map((h) => spanById.get(h.spanId)).filter((s): s is TextSpan => Boolean(s));
    const ocr = hits.filter((s) => s.source === "ocr" && s.frameId).map((s) => s.frameId!);
    const speech = hits.filter((s) => s.source === "speech");
    const temporal = speech.flatMap((s) => nearest(s.startMs, s.endMs - s.startMs + 8000, 3));
    const windows = speech.map((s) => [s.startMs - 3000, s.endMs + 8000] as const);
    const inWindow = events.filter((e) => windows.some(([a, b]) => e.startMs <= b && e.endMs >= a)).sort((a, b) => b.magnitude - a.magnitude);
    const change = inWindow.flatMap((e) => frames.filter((f) => f.eventIds.includes(e.id)).map((f) => f.id));
    const method: string[] = [];
    if (ocr.length) method.push("screen text");
    if (speech.length) method.push("speech timing");
    if (change.length) method.push("visual change");
    let ranked = [...fuse([ocr, temporal, change]).entries()].sort((a, b) => b[1] - a[1]);
    if (!ranked.length) {
      // Nothing matched the claim's words (a silent demo, or different wording): look across the whole video instead, one distinct
      // screen at even steps through the timeline, so the judge sees the demo's course rather than only its biggest cuts.
      method.push("spread across the video (no text matched)");
      const distinct = frames.filter((f) => !f.sameAs);
      const step = distinct.length / Math.min(cap, distinct.length || 1);
      const spread = Array.from({ length: Math.min(cap, distinct.length) }, (_, i) => distinct[Math.floor(i * step)]!.id);
      ranked = spread.map((id, i) => [id, 1 / (60 + i + 1)] as [string, number]);
    }
    const picked: string[] = [];
    for (const [id] of ranked) {
      if (picked.length >= (method.includes("spread across the video (no text matched)") ? cap : perClaim)) break;
      if (picked.includes(id)) continue;
      picked.push(id);
      // keep the frame before a change next to the frame after it
      const f = frames.find((x) => x.id === id)!;
      for (const ev of f.eventIds) {
        const partner = frames.find((x) => x.id !== id && x.eventIds.includes(ev));
        if (partner && !picked.includes(partner.id) && picked.length < perClaim) picked.push(partner.id);
      }
    }
    return { claimId: c.id, scores: new Map(ranked), picked, spanIds: hits.slice(0, 8).map((s) => s.id), method };
  });
  // video-wide image budget: best-scoring images first, each claim keeps its best one
  const best = new Map<string, number>();
  for (const p of per) for (const id of p.picked) { const f = frames.find((x) => x.id === id)!; best.set(imageOf(f), Math.max(best.get(imageOf(f)) ?? 0, p.scores.get(id) ?? 0)); }
  const keep = new Set<string>();
  for (const p of per) { const f = frames.find((x) => x.id === p.picked[0]); if (f) keep.add(imageOf(f)); }
  for (const [img] of [...best.entries()].sort((a, b) => b[1] - a[1])) { if (keep.size >= cap) break; keep.add(img); }
  return per.map((p) => ({
    claimId: p.claimId,
    frameIds: p.picked.filter((id) => keep.has(imageOf(frames.find((x) => x.id === id)!))).sort((a, b) => frames.find((x) => x.id === a)!.timeMs - frames.find((x) => x.id === b)!.timeMs),
    spanIds: p.spanIds,
    method: p.method,
  }));
}
