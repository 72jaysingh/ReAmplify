import { readFile } from "node:fs/promises";
import { runTool, TOOLS } from "../exec.js";

/** A timed piece of text: something said (speech), shown (ocr) or written in the captions file. Captions and screen text are untrusted. */
export interface TextSpan { id: string; source: "speech" | "ocr"; startMs: number; endMs: number; text: string; confidence: number | null; frameId?: string; box?: [number, number, number, number] }

const clock = (s: string): number => {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/.exec(s.trim());
  if (!m) return NaN;
  return ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]!.padEnd(3, "0"));
};
const clean = (s: string) => s.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

/**
 * Parses WebVTT or SRT captions into spans. Automatic YouTube captions repeat the previous line in each cue and add 10 ms filler cues;
 * those repeats are dropped so each spoken line appears once. Cues outside the video or with an end before their start are dropped and counted.
 */
export function parseCaptions(text: string, durationMs: number): { spans: TextSpan[]; dropped: number } {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/);
  const spans: TextSpan[] = [];
  let dropped = 0, last = "";
  for (const b of blocks) {
    const lines = b.split("\n");
    const ti = lines.findIndex((l) => l.includes("-->"));
    if (ti < 0) continue;
    const [a, rest] = lines[ti]!.split("-->");
    const start = clock(a!), end = clock(rest!.trim().split(/\s+/)[0]!);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start > durationMs + 2000) { dropped++; continue; }
    if (end - start < 50) continue;
    for (const raw of lines.slice(ti + 1)) {
      const t = clean(raw);
      if (!t || t === last) continue;
      last = t;
      spans.push({ id: `s${spans.length + 1}`, source: "speech", startMs: start, endMs: Math.min(end, durationMs), text: t, confidence: null });
    }
  }
  return { spans, dropped };
}
export async function readCaptions(file: string, durationMs: number) {
  return parseCaptions(await readFile(file, "utf8"), durationMs);
}

/** Groups Tesseract's word table into lines with their mean confidence and a box in 0-1 frame coordinates. Lines under 50 confidence are dropped. */
export function parseTesseractTsv(tsv: string, width: number, height: number): { text: string; confidence: number; box: [number, number, number, number] }[] {
  const rows = tsv.replace(/\r/g, "").split("\n").slice(1).map((l) => l.split("\t")).filter((c) => c.length >= 12 && c[0] === "5");
  const lines = new Map<string, { words: string[]; confs: number[]; x0: number; y0: number; x1: number; y1: number }>();
  for (const c of rows) {
    const word = (c[11] ?? "").trim(), conf = Number(c[10]);
    if (!word || conf < 0) continue;
    const key = `${c[2]}.${c[3]}.${c[4]}`;
    const [l, t, w, h] = [Number(c[6]), Number(c[7]), Number(c[8]), Number(c[9])];
    const e = lines.get(key) ?? { words: [], confs: [], x0: Infinity, y0: Infinity, x1: 0, y1: 0 };
    e.words.push(word); e.confs.push(conf);
    e.x0 = Math.min(e.x0, l); e.y0 = Math.min(e.y0, t); e.x1 = Math.max(e.x1, l + w); e.y1 = Math.max(e.y1, t + h);
    lines.set(key, e);
  }
  const out = [];
  for (const e of lines.values()) {
    const text = e.words.join(" ");
    const confidence = e.confs.reduce((a, b) => a + b, 0) / e.confs.length;
    if (confidence < 50 || !/[\p{L}\p{N}]{2,}/u.test(text)) continue;
    const r = (v: number, d: number) => Math.round((v / d) * 1000) / 1000;
    out.push({ text, confidence: Math.round(confidence), box: [r(e.x0, width), r(e.y0, height), r(e.x1, width), r(e.y1, height)] as [number, number, number, number] });
  }
  return out;
}
/** Reads the text on one frame. Sparse-text mode (psm 11) suits app screens, where text sits in buttons and labels, not paragraphs. */
export async function ocrFrame(path: string, width: number, height: number, lang = process.env.REAMPLIFY_OCR_LANG ?? "eng") {
  const { stdout } = await runTool(TOOLS.tesseract, [path, "stdout", "-l", lang, "--psm", "11", "tsv"], { timeoutMs: 60_000, maxBytes: 8 * 1024 * 1024 });
  return parseTesseractTsv(stdout.toString(), width, height);
}
