import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { runTool, TOOLS } from "../exec.js";
import { sha256 } from "../run.js";

/** The scan copy: small and grey, enough to see that pixels changed, cheap to decode. */
export const SCAN: { readonly fps: number; readonly width: number; readonly height: number; readonly gridX: number; readonly gridY: number } = { fps: 5, width: 96, height: 54, gridX: 12, gridY: 6 };
/** A pixel counts as changed when its grey level moves by more than this (0-255). */
const PIXEL_DELTA = 25;
/** A transition: one grid cell mostly changed (catches a small banner), or a visible share of the whole screen. */
const CELL_SIGNIFICANT = 0.25;
const FRAME_SIGNIFICANT = 0.05;
const SCENE_CUT = 0.4;

export interface FrameStat { index: number; timeMs: number; changed: number; cellMax: number; box: [number, number, number, number] | null; hash: string }
export interface ChangeEvent { id: string; startMs: number; endMs: number; type: "scene" | "region" | "screen"; beforeIndex: number; afterIndex: number; changedBox: [number, number, number, number] | null; magnitude: number }
export interface SelectedFrame { index: number; timeMs: number; reasons: string[]; priority: number; hash: string; eventIds: string[] }

/** Difference hash of a grey image (64 bits as hex), from a 9x8 downsample. Identical screens get identical or near hashes. */
export function dhash(gray: Uint8Array, w: number, h: number): string {
  const cell = (x: number, y: number) => {
    const x0 = Math.floor((x * w) / 9), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / 9));
    const y0 = Math.floor((y * h) / 8), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / 8));
    let s = 0, n = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { s += gray[yy * w + xx]!; n++; }
    return s / n;
  };
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += cell(x, y) > cell(x + 1, y) ? "1" : "0";
  return BigInt("0b" + bits).toString(16).padStart(16, "0");
}
export function hamming(a: string, b: string): number {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

/** Per frame: the share of changed pixels, the most-changed grid cell and the box around changed cells. */
export function frameStats(frames: Uint8Array[], w = SCAN.width, h = SCAN.height, fps: number = SCAN.fps): FrameStat[] {
  const cw = w / SCAN.gridX, ch = h / SCAN.gridY;
  return frames.map((cur, index) => {
    const hash = dhash(cur, w, h);
    const timeMs = Math.round((index * 1000) / fps);
    if (index === 0) return { index, timeMs, changed: 0, cellMax: 0, box: null, hash };
    const prev = frames[index - 1]!;
    const cells = new Array(SCAN.gridX * SCAN.gridY).fill(0);
    let total = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (Math.abs(cur[i]! - prev[i]!) > PIXEL_DELTA) { total++; cells[Math.min(SCAN.gridY - 1, Math.floor(y / ch)) * SCAN.gridX + Math.min(SCAN.gridX - 1, Math.floor(x / cw))]++; }
    }
    const per = cw * ch;
    let cellMax = 0, x0 = SCAN.gridX, y0 = SCAN.gridY, x1 = -1, y1 = -1;
    cells.forEach((c, k) => {
      const f = c / per;
      cellMax = Math.max(cellMax, f);
      if (f >= CELL_SIGNIFICANT) { const cx = k % SCAN.gridX, cy = Math.floor(k / SCAN.gridX); x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy); }
    });
    const box: FrameStat["box"] = x1 >= 0 ? [x0 / SCAN.gridX, y0 / SCAN.gridY, (x1 + 1) / SCAN.gridX, (y1 + 1) / SCAN.gridY] : null;
    return { index, timeMs, changed: total / (w * h), cellMax, box, hash };
  });
}

/** Groups runs of changing frames into events, each with the frame before and the first settled frame after. */
export function changeEvents(stats: FrameStat[]): ChangeEvent[] {
  const out: ChangeEvent[] = [];
  const sig = (s: FrameStat) => s.cellMax >= CELL_SIGNIFICANT || s.changed >= FRAME_SIGNIFICANT;
  for (let i = 1; i < stats.length; i++) {
    if (!sig(stats[i]!)) continue;
    let j = i;
    while (j + 1 < stats.length && sig(stats[j + 1]!)) j++;
    const run = stats.slice(i, j + 1);
    const peak = Math.max(...run.map((s) => s.changed));
    const boxes = run.map((s) => s.box).filter((b): b is [number, number, number, number] => b !== null);
    const box: ChangeEvent["changedBox"] = boxes.length ? [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))] : null;
    out.push({ id: `c${out.length + 1}`, startMs: stats[i - 1]!.timeMs, endMs: stats[Math.min(j + 1, stats.length - 1)]!.timeMs + 1, type: peak >= SCENE_CUT ? "scene" : peak >= FRAME_SIGNIFICANT ? "screen" : "region", beforeIndex: i - 1, afterIndex: Math.min(j + 1, stats.length - 1), changedBox: box, magnitude: Math.max(peak, ...run.map((s) => s.cellMax)) });
    i = j;
  }
  return out;
}

/**
 * Chooses the frames to keep at full resolution: the first and last, before and after every change, and one every 10 seconds.
 * Over the budget (about 40 per 3 minutes), the 10-second samples go first, then the smallest changes; the number dropped is reported.
 */
export function selectFrames(stats: FrameStat[], events: ChangeEvent[], durationMs: number): { frames: SelectedFrame[]; dropped: number; budget: number } {
  const byIndex = new Map<number, SelectedFrame>();
  const add = (index: number, reason: string, priority: number, eventId?: string) => {
    const s = stats[index];
    if (!s) return;
    const f = byIndex.get(index) ?? { index, timeMs: s.timeMs, reasons: [], priority: 0, hash: s.hash, eventIds: [] };
    if (!f.reasons.includes(reason)) f.reasons.push(reason);
    f.priority = Math.max(f.priority, priority);
    if (eventId && !f.eventIds.includes(eventId)) f.eventIds.push(eventId);
    byIndex.set(index, f);
  };
  add(0, "first", 9);
  add(stats.length - 1, "last", 9);
  for (const e of events) {
    const p = e.type === "scene" ? 5 : e.type === "screen" ? 4 : 3 + Math.min(0.9, e.magnitude);
    add(e.beforeIndex, "before change", p, e.id);
    add(e.afterIndex, "after change", p, e.id);
  }
  const step = Math.round((10_000 * SCAN.fps) / 1000);
  for (let i = step; i < stats.length - 1; i += step) add(i, "every 10 s", 1);
  const budget = Math.min(150, Math.max(20, Math.round((40 * durationMs) / 180_000)));
  let frames = [...byIndex.values()].sort((a, b) => b.priority - a.priority || a.index - b.index);
  const dropped = Math.max(0, frames.length - budget);
  frames = frames.slice(0, budget).sort((a, b) => a.index - b.index);
  return { frames, dropped, budget };
}

/** Decodes the scan copy: one small grey image per 1/5 s, from the local file only. */
export async function decodeScan(file: string, durationMs: number): Promise<Uint8Array[]> {
  const size = SCAN.width * SCAN.height;
  const { stdout } = await runTool(TOOLS.ffmpeg, ["-v", "error", "-i", file, "-an", "-sn", "-vf", `fps=${SCAN.fps},scale=${SCAN.width}:${SCAN.height}:flags=area,format=gray`, "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1"], { timeoutMs: Math.max(120_000, durationMs * 2), maxBytes: Math.ceil((durationMs / 1000 + 2) * SCAN.fps * size * 1.1) + size * 10 });
  const out: Uint8Array[] = [];
  for (let o = 0; o + size <= stdout.length; o += size) out.push(new Uint8Array(stdout.subarray(o, o + size)));
  return out;
}

export interface StoredFrame { id: string; timeMs: number; path: string; sha256: string; selectionReason: string; sameAs?: string; eventIds: string[] }
/**
 * Saves the chosen frames at up to 1280 px wide. A screen identical to one already saved (same hash) is not saved twice: it points at
 * the earlier image, so repeated slides cost nothing.
 */
/** Share of scan pixels that differ by more than the pixel threshold. */
export function pixelDiff(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - b[i]!) > PIXEL_DELTA) n++;
  return n / a.length;
}
export async function storeFrames(file: string, selected: SelectedFrame[], dir: string, scan: Uint8Array[]): Promise<StoredFrame[]> {
  await mkdir(dir, { recursive: true });
  const out: StoredFrame[] = [];
  const saved: { frame: StoredFrame; hash: string; gray: Uint8Array }[] = [];
  for (const f of selected) {
    const id = `f${out.length + 1}`;
    const gray = scan[f.index]!;
    // The same screen: near-identical hash and almost no changed pixels (under 0.3%). Either alone can mistake two text slides for one.
    const twin = saved.find((s) => hamming(s.hash, f.hash) <= 2 && pixelDiff(s.gray, gray) < 0.003)?.frame;
    if (twin) { out.push({ id, timeMs: f.timeMs, path: twin.path, sha256: twin.sha256, selectionReason: f.reasons.join(", "), sameAs: twin.id, eventIds: f.eventIds }); continue; }
    const path = join(dir, `${id}.jpg`);
    await runTool(TOOLS.ffmpeg, ["-v", "error", "-y", "-ss", (f.timeMs / 1000).toFixed(3), "-i", file, "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3", path], { timeoutMs: 60_000 });
    const frame: StoredFrame = { id, timeMs: f.timeMs, path, sha256: sha256(await readFile(path)), selectionReason: f.reasons.join(", "), eventIds: f.eventIds };
    out.push(frame);
    saved.push({ frame, hash: f.hash, gray });
  }
  return out;
}
