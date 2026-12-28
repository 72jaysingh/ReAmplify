import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runTool, ToolError, TOOLS } from "../exec.js";
import { sha256 } from "../run.js";
import type { StoredFrame } from "./frames.js";
import { allowedVideoUrl, MediaError } from "./media.js";
/**
 * The fallback when YouTube offers only images for a video (seen 2026-12-27 from an AWS address with signed-in cookies: "Only images are
 * available for download", SABR-only streaming). YouTube's storyboards are sheets of small thumbnails across the whole video; with the
 * captions, they still show the demo's course and what was said. They are too small for screen text, and they are not the video: the
 * report says so.
 *
 * Checked on a real video (147 s): sb0 = 320x180 thumbnails, 3x3 per sheet, one every 1.96 s, 9 sheets, WebP inside an MHTML file.
 */
export interface StoryboardPart { contentType: string; durationS: number; bytes: Buffer }
/** Splits yt-dlp's storyboard MHTML into its image parts. Each part declares its byte length, which is trusted only within the file. */
export function parseStoryboardMhtml(buf: Buffer): StoryboardPart[] {
  const head = buf.subarray(0, 4096).toString("latin1");
  const boundary = /boundary="([^"]+)"/i.exec(head)?.[1];
  if (!boundary) throw new MediaError("The storyboard file has no MIME boundary.");
  const marker = Buffer.from(`--${boundary}`, "latin1");
  const parts: StoryboardPart[] = [];
  let at = buf.indexOf(marker);
  while (at >= 0) {
    const hStart = at + marker.length;
    const hEnd = buf.indexOf("\r\n\r\n", hStart, "latin1") >= 0 ? buf.indexOf("\r\n\r\n", hStart, "latin1") : buf.indexOf("\n\n", hStart, "latin1");
    if (hEnd < 0) break;
    const headers = buf.subarray(hStart, hEnd).toString("latin1");
    const sep = buf[hEnd] === 13 ? 4 : 2;
    const type = /content-type:\s*([^\s;]+)/i.exec(headers)?.[1]?.toLowerCase() ?? "";
    const len = Number(/content-length:\s*(\d+)/i.exec(headers)?.[1] ?? NaN);
    const next = buf.indexOf(marker, hEnd + sep);
    if (type.startsWith("image/")) {
      const end = Number.isFinite(len) ? Math.min(hEnd + sep + len, next < 0 ? buf.length : next) : next < 0 ? buf.length : next;
      parts.push({ contentType: type, durationS: Number(/x\.yt-dlp\.duration:\s*([\d.]+)/i.exec(headers)?.[1] ?? NaN), bytes: buf.subarray(hEnd + sep, end) });
    }
    at = next;
  }
  return parts;
}
/**
 * Time of each thumbnail: sheets are consecutive, and a full sheet's duration divided by its tile count is the step between thumbnails
 * (a last, partial sheet would give a wrong step, so the first full sheet's step is used for all). Thumbnails past the end are dropped.
 */
export function tileTimes(sheets: { durationS: number }[], tilesPerSheet: number, videoDurationS: number): number[][] {
  const step = (sheets.find((s) => Number.isFinite(s.durationS) && s.durationS > 0)?.durationS ?? 0) / tilesPerSheet;
  if (!step) throw new MediaError("The storyboard does not say how long its sheets last.");
  return sheets.map((_, si) => Array.from({ length: tilesPerSheet }, (_, k) => Math.round((si * tilesPerSheet + k) * step * 1000)).filter((ms) => ms < videoDurationS * 1000));
}
export interface Storyboard { frames: StoredFrame[]; captions: string | null; videoId: string | null; durationMs: number; tile: { width: number; height: number; stepMs: number }; sha256: string; bytes: number }
/** Downloads the best storyboard (sb0, else sb1, sb2) and the captions, and cuts the sheets into timestamped thumbnails. */
export async function downloadStoryboard(url: string, dir: string, cookiesFile?: string): Promise<Storyboard> {
  const u = allowedVideoUrl(url);
  if (!u) throw new MediaError("Only https links to YouTube or Vimeo are downloaded.");
  let out: string;
  try {
    out = (await runTool(TOOLS.ytdlp, ["--js-runtimes", "node", ...(cookiesFile ? ["--cookies", cookiesFile] : []), "--no-playlist", "--no-progress", "-f", "sb0/sb1/sb2",
      "--write-subs", "--write-auto-subs", "--sub-langs", "en.*,en", "--sub-format", "vtt",
      "--print", "after_move:%(id)s\t%(format_id)s\t%(rows)s\t%(columns)s\t%(width)s\t%(height)s\t%(duration)s",
      "-o", join(dir, "storyboard.%(ext)s"), "--", u.toString()], { timeoutMs: 5 * 60_000 })).stdout.toString();
  } catch (e) {
    const why = e instanceof ToolError ? e.stderr.split(/\r?\n/).filter((l) => l.startsWith("ERROR:")).pop()?.replace(/^ERROR:\s*/, "") : undefined;
    throw new MediaError(`The storyboard could not be downloaded either: ${why ?? (e as Error).message}`);
  }
  const [videoId, , rows, cols, w, h, dur] = (out.trim().split(/\r?\n/).pop() ?? "").split("\t");
  const tiles = Number(rows) * Number(cols), durationS = Number(dur);
  if (!tiles || !durationS) throw new MediaError("The storyboard's grid or the video's duration was not reported.");
  const names = await readdir(dir);
  const mhtml = names.find((n) => n.startsWith("storyboard.") && n.endsWith(".mhtml"));
  if (!mhtml) throw new MediaError("The storyboard file was not written.");
  const buf = await readFile(join(dir, mhtml));
  const sheets = parseStoryboardMhtml(buf);
  const times = tileTimes(sheets, tiles, durationS);
  const fdir = join(dir, "frames");
  await mkdir(fdir, { recursive: true });
  const frames: StoredFrame[] = [];
  for (const [si, sheet] of sheets.entries()) {
    if (!times[si]!.length) continue;
    const ext = sheet.contentType.includes("webp") ? "webp" : "jpg";
    const sp = join(dir, `sheet${si + 1}.${ext}`);
    await writeFile(sp, sheet.bytes);
    // untile splits a grid image into its tiles, in reading order
    await runTool(TOOLS.ffmpeg, ["-v", "error", "-y", "-i", sp, "-vf", `untile=${cols}x${rows}`, "-q:v", "3", join(fdir, `s${si + 1}_%02d.jpg`)], { timeoutMs: 60_000 });
    for (const [k, t] of times[si]!.entries()) {
      const p = join(fdir, `s${si + 1}_${String(k + 1).padStart(2, "0")}.jpg`);
      const bytes = await readFile(p).catch(() => null);
      if (!bytes) continue;
      frames.push({ id: `f${frames.length + 1}`, timeMs: t, path: p, sha256: sha256(bytes), selectionReason: "storyboard thumbnail", eventIds: [] });
    }
  }
  const vtt = names.filter((n) => n.startsWith("storyboard.") && n.endsWith(".vtt"));
  const caption = vtt.find((n) => /\.en\.vtt$/.test(n)) ?? vtt[0] ?? null;
  return { frames, captions: caption ? join(dir, caption) : null, videoId: videoId || null, durationMs: Math.round(durationS * 1000), tile: { width: Number(w), height: Number(h), stepMs: times[0]![1]! - times[0]![0]! || 0 }, sha256: sha256(buf), bytes: buf.length };
}
