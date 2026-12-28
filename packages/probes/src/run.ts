/**
 * The shared shape of every check ReAmplify runs on a submission: video, live site, code build, problem re-check.
 *
 * Rules every check follows:
 * - It records exactly what it judged (`subject`): the address, the content hash of the bytes it read, and the commit or version.
 *   A later rerun or a backtest "as of the deadline" can then prove it judged the same thing.
 * - A check that could not run says so (`status: "unknown"` with a reason). Not being able to run is never negative evidence.
 * - Findings use the engine's claim statuses, so they feed evaluateSubmission and the evidence ledger unchanged.
 * - Anything a model concluded is marked `byModel`, and cites artifacts a person can open.
 */
import { createHash } from "node:crypto";
import type { FindingStatus } from "@reamplify/core";

export const PROBE_KINDS = ["video", "site", "code", "problem"] as const;
export type ProbeKind = (typeof PROBE_KINDS)[number];
/** ok: the check ran in full. partial: some parts ran (say why in `coverage`). unknown: it could not run. failed: a fault in ReAmplify itself. */
export type ProbeStatus = "ok" | "partial" | "unknown" | "failed";

export interface ProbeSubject {
  /** Where the input came from: a URL, or a file path for local runs. */
  source: string;
  /** How it was obtained, for the terms record: downloaded, uploaded, fetched page, cloned repository. */
  accessMethod: "downloaded" | "uploaded" | "local-file" | "public-fetch" | "git-clone";
  /** sha256 of the exact bytes judged. */
  sha256: string;
  bytes: number;
  /** A git commit, a video id, or a page's Last-Modified: whatever pins the version further. */
  version?: string;
  retrievedAt: string;
}

export interface ProbeArtifact {
  /** Stable id used in citations, for example f12 (a frame) or s4 (a text span). */
  id: string;
  kind: "frame" | "text" | "change" | "screenshot" | "log" | "file";
  /** Path inside the run's output folder. */
  path?: string;
  sha256?: string;
  /** Milliseconds from the start of a video, for media artifacts. */
  startMs?: number;
  endMs?: number;
  text?: string;
}

export interface ProbeFinding {
  claimId: string;
  claim: string;
  /** The engine's status, so evaluateSubmission can use it directly. */
  status: FindingStatus;
  /** The check's own, finer status (for video: demonstrated, partial, claimed_only, contradicted, inconclusive). */
  detail: string;
  observations: { text: string; evidenceIds: string[] }[];
  limitations: string[];
  /** Set when a person should look: a contradiction, a validation failure, an unreadable frame. */
  reviewReason?: string;
  byModel: boolean;
}

/** pass/warn/fail is the tool's own reading (an error is an error); unknown when it could not be measured. Never a score. */
export interface ProbeFact { id: string; label: string; value: string; status: "pass" | "warn" | "fail" | "unknown"; evidenceIds: string[] }
export interface ProbeRun {
  id: string;
  probe: ProbeKind;
  /** Bump when the check's method changes, so cached results from an older method are not reused. */
  probeVersion: string;
  subject: ProbeSubject | null;
  status: ProbeStatus;
  /** Why the status is not ok. */
  reason?: string;
  /** What each part of the check covered, in words: { visual: "complete", speech: "unavailable: no captions" }. */
  coverage: Record<string, string>;
  findings: ProbeFinding[];
  /** Things the check measured directly, not claims: "3 console errors", "no horizontal scrolling on a phone". Each cites its artifacts. */
  facts?: ProbeFact[];
  artifacts: ProbeArtifact[];
  /** Measured cost and effort: seconds, frames kept, model calls, tokens. Never estimated. */
  metrics: Record<string, number>;
  warnings: string[];
  startedAt: string;
  finishedAt: string;
  modelsUsed: string[];
}

export function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/** The cache key for a check: same input bytes, same method version and settings give the same key, so finished work is reused. */
export function runKey(probe: ProbeKind, probeVersion: string, inputSha: string, settings: unknown): string {
  return `${probe}_${sha256(`${probeVersion}|${inputSha}|${JSON.stringify(settings)}`).slice(0, 24)}`;
}

/** The key the Lab uses to queue and look up a site check: lower-cased host, no hash, no query, no trailing slash. */
export const siteDedupeKey = (url: string): string => {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}`;
  } catch { return url.trim().toLowerCase().replace(/[?#].*$/, "").replace(/\/+$/, ""); }
};
