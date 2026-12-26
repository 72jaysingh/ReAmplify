import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { runTool, TOOLS } from "../exec.js";
import { sha256, type ProbeSubject } from "../run.js";

export interface MediaInfo {
  durationMs: number;
  /** Offset of the first presented frame. All times in the engine are measured from here. */
  startMs: number;
  width: number;
  height: number;
  rotation: number;
  videoCodec: string;
  container: string;
  hasAudio: boolean;
  audioCodec: string | null;
  /** Subtitle tracks inside the file (rare in pitch videos). */
  subtitleStreams: number;
}
export interface MediaLimits { maxDurationMs: number; maxBytes: number }
export const DEFAULT_LIMITS: MediaLimits = { maxDurationMs: 20 * 60_000, maxBytes: 1024 * 1024 * 1024 };

export class MediaError extends Error {}

/** Reads the container and streams with ffprobe. Refuses files over the limits, and anything without a video stream. */
export async function probeMedia(file: string, limits: MediaLimits = DEFAULT_LIMITS): Promise<MediaInfo> {
  const size = (await stat(file)).size;
  if (size > limits.maxBytes) throw new MediaError(`The video is ${Math.round(size / 1e6)} MB, over the ${Math.round(limits.maxBytes / 1e6)} MB limit.`);
  const { stdout } = await runTool(TOOLS.ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { timeoutMs: 30_000 });
  const j = JSON.parse(stdout.toString()) as { format?: { duration?: string; start_time?: string; format_name?: string }; streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; tags?: Record<string, string>; side_data_list?: { rotation?: number }[] }[] };
  const v = j.streams?.find((s) => s.codec_type === "video");
  if (!v) throw new MediaError("The file has no video stream.");
  const a = j.streams?.find((s) => s.codec_type === "audio");
  const durationMs = Math.round(Number(j.format?.duration ?? 0) * 1000);
  if (!durationMs) throw new MediaError("The video's duration could not be read.");
  if (durationMs > limits.maxDurationMs) throw new MediaError(`The video is ${Math.round(durationMs / 60000)} minutes long, over the ${Math.round(limits.maxDurationMs / 60000)}-minute limit.`);
  const rot = Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0);
  return {
    durationMs, startMs: Math.round(Number(j.format?.start_time ?? 0) * 1000),
    width: v.width ?? 0, height: v.height ?? 0, rotation: Number.isFinite(rot) ? rot : 0,
    videoCodec: v.codec_name ?? "unknown", container: j.format?.format_name ?? "unknown",
    hasAudio: Boolean(a), audioCodec: a?.codec_name ?? null,
    subtitleStreams: j.streams?.filter((s) => s.codec_type === "subtitle").length ?? 0,
  };
}

export async function fileSubject(file: string, source: string, accessMethod: ProbeSubject["accessMethod"], version?: string): Promise<ProbeSubject> {
  const bytes = await readFile(file);
  return { source, accessMethod, sha256: sha256(bytes), bytes: bytes.length, ...(version ? { version } : {}), retrievedAt: new Date().toISOString() };
}

/**
 * Video sites ReAmplify downloads from (owner's decision, 2026-12-26: download linked videos, with the terms risk recorded in
 * docs/PROBES.md). Only these hosts, and only https. The address goes to yt-dlp as one argument; ffmpeg only ever reads the local file.
 */
const VIDEO_HOSTS = /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com)$/i;
export function allowedVideoUrl(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && VIDEO_HOSTS.test(u.hostname) ? u : null;
  } catch {
    return null;
  }
}
export interface Downloaded { file: string; captions: string | null; videoId: string | null; title: string | null }
/** Downloads a linked video (at most 720p, MP4) and its captions, uploaded or automatic, into `dir`. */
export async function downloadVideo(url: string, dir: string, limits: MediaLimits = DEFAULT_LIMITS): Promise<Downloaded> {
  const u = allowedVideoUrl(url);
  if (!u) throw new MediaError("Only https links to YouTube or Vimeo are downloaded.");
  const { stdout } = await runTool(TOOLS.ytdlp, [
    "--no-playlist", "--no-progress", "--restrict-filenames",
    "-f", "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]/b",
    "--merge-output-format", "mp4", "--max-filesize", String(limits.maxBytes),
    "--match-filter", `duration <= ${Math.round(limits.maxDurationMs / 1000)}`,
    "--write-subs", "--write-auto-subs", "--sub-langs", "en.*,en", "--sub-format", "vtt",
    "--print", "after_move:%(id)s\t%(title)s",
    "-o", join(dir, "source.%(ext)s"), "--", u.toString(),
  ], { timeoutMs: 15 * 60_000 });
  const [videoId, title] = (stdout.toString().trim().split(/\r?\n/).pop() ?? "").split("\t");
  const names = await readdir(dir);
  const video = names.find((n) => /^source\.(mp4|mkv|webm|mov)$/i.test(n));
  if (!video) throw new MediaError("The video could not be downloaded (it may be private, removed or longer than the limit).");
  const vtt = names.filter((n) => n.startsWith("source.") && n.endsWith(".vtt"));
  // Uploaded captions are preferred over automatic ones: yt-dlp names automatic English "en" too, so prefer a non-"orig" exact match.
  const caption = vtt.find((n) => /\.en\.vtt$/.test(n)) ?? vtt[0] ?? null;
  return { file: join(dir, video), captions: caption ? join(dir, caption) : null, videoId: videoId || null, title: title || null };
}
