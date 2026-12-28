import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { ModelPort } from "@reamplify/agents";
import { ToolMissingError } from "../exec.js";
import { runKey, type ProbeRun, type ProbeSubject } from "../run.js";
import { changeEvents, decodeScan, frameStats, selectFrames, storeFrames, SCAN, type ChangeEvent, type StoredFrame } from "./frames.js";
import { modelJudge, rulesJudge } from "./judge.js";
import { DEFAULT_LIMITS, downloadVideo, fileSubject, MediaError, probeMedia, type MediaLimits } from "./media.js";
import { retrieve, type VideoClaim } from "./retrieve.js";
import { EvidenceIndex } from "./store.js";
import { downloadStoryboard } from "./storyboard.js";
import { ocrFrame, readCaptions, type TextSpan } from "./text.js";

/** Bump when frame selection, OCR, retrieval or judging changes, so results from the older method are not reused. */
export const VIDEO_PROBE_VERSION = "video-2";

export interface VideoProbeInput {
  /** A local file, or a YouTube/Vimeo link that is downloaded first. Exactly one. */
  file?: string;
  url?: string;
  /** Timed captions (WebVTT or SRT) supplied with the video. Preferred over downloaded automatic captions. */
  captions?: string;
  claims: VideoClaim[];
  outDir: string;
  /** A YouTube cookies.txt for the download (see downloadVideo). */
  cookiesFile?: string;
  /** "rules" runs no model. A ModelPort that reads images runs the model judge. */
  judge: "rules" | ModelPort;
  limits?: MediaLimits;
  now?: () => Date;
}

/**
 * Runs the video check and writes, in outDir: manifest.json, frames/, transcript.json, evidence.sqlite, retrieval.json, report.json.
 * The report is a ProbeRun: what was judged (with its hash), what each part covered, and one finding per claim with frame citations.
 * When a video site offers only still images (YouTube to some cloud addresses), the check falls back to the site's storyboard
 * thumbnails and captions, and the report says it judged those, not the video.
 */
export async function runVideoProbe(inp: VideoProbeInput): Promise<ProbeRun> {
  const now = inp.now ?? (() => new Date());
  const started = now();
  const t0 = performance.now();
  const out = resolve(inp.outDir);
  await mkdir(out, { recursive: true });
  const limits = inp.limits ?? DEFAULT_LIMITS;
  const warnings: string[] = [];
  const coverage: Record<string, string> = {};
  const metrics: Record<string, number> = {};
  const finish = async (run: Omit<ProbeRun, "startedAt" | "finishedAt" | "probe" | "probeVersion" | "metrics">): Promise<ProbeRun> => {
    metrics.seconds = Math.round((performance.now() - t0) / 100) / 10;
    const r: ProbeRun = { probe: "video", probeVersion: VIDEO_PROBE_VERSION, ...run, metrics, startedAt: started.toISOString(), finishedAt: now().toISOString() };
    await writeFile(join(out, "report.json"), JSON.stringify(r, null, 2));
    return r;
  };
  const notRun = (reason: string, subject: ProbeSubject | null = null, id = `video_${Date.now()}`) => finish({ id, subject, status: "unknown", reason, coverage: { visual: "not run", speech: "not run" }, findings: [], artifacts: [], warnings, modelsUsed: [] });
  const keyFor = (sha: string, extra: Record<string, unknown> = {}) => runKey("video", VIDEO_PROBE_VERSION, sha, { claims: inp.claims, judge: inp.judge === "rules" ? "rules" : inp.judge.id, ...extra });

  // ---- 1. intake
  let file = inp.file, captionsFile = inp.captions ?? null, subject: ProbeSubject;
  try {
    if (inp.url) {
      const d = await downloadVideo(inp.url, out, limits, inp.cookiesFile).catch((e: unknown) => {
        if (e instanceof MediaError && /format is not available|only images/i.test(e.message)) { warnings.push(`Full download refused: ${e.message.slice(0, 900)}`); return null; }
        throw e;
      });
      if (!d) return await storyboardRun(inp.url);
      file = d.file;
      if (d.attempt && d.attempt !== "default") warnings.push(`The video site refused the usual download; it worked on the second attempt (${d.attempt}).`);
      if (!captionsFile && d.captions) { captionsFile = d.captions; warnings.push("Captions are the video site's own (uploaded or automatic). They are what the site heard, not a verified transcript."); }
      subject = await fileSubject(file, inp.url, "downloaded", d.videoId ?? undefined);
    } else if (file) {
      subject = await fileSubject(file, resolve(file), "local-file");
    } else throw new MediaError("Give a video file or a link.");
  } catch (e) {
    return notRun(e instanceof ToolMissingError ? `${e.tool} is not installed, so the video could not be read.` : (e as Error).message);
  }
  const id = keyFor(subject.sha256);
  let media;
  try { media = await probeMedia(file!, limits); } catch (e) { return notRun((e as Error).message, subject, id); }

  // ---- 2. visual: scan, find changes, keep frames
  const scan = await decodeScan(file!, media.durationMs);
  const stats = frameStats(scan);
  const events = changeEvents(stats);
  const sel = selectFrames(stats, events, media.durationMs);
  const frames: StoredFrame[] = await storeFrames(file!, sel.frames, join(out, "frames"), scan);
  coverage.visual = `complete at ${SCAN.fps} frames per second (changes shorter than ${1000 / SCAN.fps} ms can be missed)`;
  if (sel.dropped) { coverage.visual += `; ${sel.dropped} candidate frame(s) over the budget of ${sel.budget} were not kept`; warnings.push(`${sel.dropped} candidate frames were dropped to stay within ${sel.budget}. The smallest changes and the 10-second samples went first.`); }
  metrics.scanFrames = scan.length; metrics.changeEvents = events.length; metrics.framesKept = frames.length; metrics.imagesStored = frames.filter((f) => !f.sameAs).length;

  // ---- 3. screen text
  const spans: TextSpan[] = [];
  const outW = Math.min(1280, media.width), outH = media.width ? Math.round((media.height * outW) / media.width) : media.height;
  try {
    const byImage = new Map<string, { text: string; confidence: number; box: [number, number, number, number] }[]>();
    const o0 = performance.now();
    for (const f of frames.filter((x) => !x.sameAs)) byImage.set(f.id, await ocrFrame(f.path, outW, outH));
    metrics.ocrSeconds = Math.round((performance.now() - o0) / 100) / 10;
    for (const f of frames) for (const l of byImage.get(f.sameAs ?? f.id) ?? []) spans.push({ id: `o${spans.length + 1}`, source: "ocr", startMs: f.timeMs, endMs: f.timeMs + 1, text: l.text, confidence: l.confidence, frameId: f.id, box: l.box });
    coverage.screenText = `read on ${byImage.size} distinct frame(s)`;
  } catch (e) {
    coverage.screenText = e instanceof ToolMissingError ? "unavailable: tesseract is not installed" : `failed: ${(e as Error).message}`;
  }

  // ---- 4. speech
  if (captionsFile) {
    const c = await readCaptions(captionsFile, media.durationMs);
    c.spans.forEach((s, i) => spans.push({ ...s, id: `s${i + 1}` }));
    coverage.speech = `captions: ${c.spans.length} line(s)${c.dropped ? `, ${c.dropped} invalid cue(s) dropped` : ""}`;
  } else coverage.speech = media.hasAudio ? "unavailable: no captions, and no speech-to-text engine is configured yet" : "silent: the video has no audio track";
  await writeFile(join(out, "manifest.json"), JSON.stringify({ subject, media, scan: SCAN, samplingGapMs: 1000 / SCAN.fps, budget: sel.budget, dropped: sel.dropped, frames, changes: events, probeVersion: VIDEO_PROBE_VERSION }, null, 2));
  const gaps = [coverage.screenText, coverage.speech].filter((c) => c!.startsWith("unavailable") || c!.startsWith("failed"));
  return judgeAndReport(id, subject, frames, spans, events, coverage.screenText!.startsWith("read"), gaps.length ? gaps.join("; ") : undefined);

  /** YouTube offered only images: the storyboard thumbnails and the captions, judged the same way. Weaker evidence, and the report says so. */
  async function storyboardRun(url: string): Promise<ProbeRun> {
    let sb;
    try { sb = await downloadStoryboard(url, out, inp.cookiesFile); } catch (e) { return notRun((e as Error).message); }
    const subject: ProbeSubject = { source: url, accessMethod: "downloaded", sha256: sb.sha256, bytes: sb.bytes, ...(sb.videoId ? { version: sb.videoId } : {}), retrievedAt: started.toISOString() };
    warnings.push("The video site offered only still images to this address, so the check used its storyboard (small thumbnails across the video) and the captions, not the video itself.");
    coverage.visual = `storyboard thumbnails only: ${sb.frames.length} at ${sb.tile.width}x${sb.tile.height}, one every ${(sb.tile.stepMs / 1000).toFixed(1)} s; motion between them and fine detail are not seen`;
    coverage.screenText = `not read: ${sb.tile.width}x${sb.tile.height} thumbnails are too small for reliable text recognition`;
    const spans: TextSpan[] = [];
    const cap = inp.captions ?? sb.captions;
    if (cap) { const c = await readCaptions(cap, sb.durationMs); c.spans.forEach((s, i) => spans.push({ ...s, id: `s${i + 1}` })); coverage.speech = `captions: ${c.spans.length} line(s), the video site's own`; }
    else coverage.speech = "unavailable: no captions";
    metrics.framesKept = sb.frames.length;
    await writeFile(join(out, "manifest.json"), JSON.stringify({ subject, storyboard: sb.tile, durationMs: sb.durationMs, frames: sb.frames, probeVersion: VIDEO_PROBE_VERSION }, null, 2));
    return judgeAndReport(keyFor(subject.sha256, { storyboard: true }), subject, sb.frames, spans, [], false, "only storyboard thumbnails and captions were available, not the video");
  }

  /** Index, retrieve, judge, report: the same for a full video and a storyboard. */
  async function judgeAndReport(id: string, subject: ProbeSubject, frames: StoredFrame[], spans: TextSpan[], events: ChangeEvent[], ocrAvailable: boolean, partialReason?: string): Promise<ProbeRun> {
    metrics.speechSpans = spans.filter((s) => s.source === "speech").length; metrics.ocrSpans = spans.filter((s) => s.source === "ocr").length;
    await writeFile(join(out, "transcript.json"), JSON.stringify(spans.filter((s) => s.source === "speech"), null, 2));
    const index = EvidenceIndex.build(join(out, `evidence-${subject.sha256.slice(0, 12)}-${VIDEO_PROBE_VERSION}.sqlite`), frames, spans, events);
    const retrieved = retrieve(index, inp.claims, frames, spans, events);
    index.close();
    await writeFile(join(out, "retrieval.json"), JSON.stringify(retrieved, null, 2));
    const jIn = { claims: inp.claims, retrieved, frames, spans, ocrAvailable };
    let judged;
    try {
      judged = inp.judge === "rules" ? { ...rulesJudge(jIn), injections: [] as string[] } : await modelJudge(jIn, inp.judge);
    } catch (e) {
      warnings.push(`The model judge could not run (${(e as Error).message}); the rules judge was used instead.`);
      judged = { ...rulesJudge(jIn), injections: [] as string[] };
    }
    metrics.modelCalls = judged.calls; metrics.invalidCitations = judged.invalidCitations; metrics.inputTokens = judged.inputTokens; metrics.outputTokens = judged.outputTokens;
    coverage.judge = judged.modelId ? `model: ${judged.modelId}` : "rules (no model): screen text and speech only, it cannot see actions";
    if (judged.injections.length) warnings.push(`${judged.injections.length} instruction-like text(s) found in the video were treated as data.`);
    return finish({
      id, subject, status: partialReason ? "partial" : "ok", ...(partialReason ? { reason: partialReason } : {}),
      coverage, findings: judged.findings, warnings, modelsUsed: judged.modelId ? [judged.modelId] : [],
      artifacts: [
        ...frames.map((f) => ({ id: f.id, kind: "frame" as const, path: f.path.slice(out.length + 1), sha256: f.sha256, startMs: f.timeMs })),
        ...spans.map((s) => ({ id: s.id, kind: "text" as const, startMs: s.startMs, endMs: s.endMs, text: s.text })),
      ],
    });
  }
}
