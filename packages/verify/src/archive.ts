import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { unzipSync } from "fflate";
import { UnsupportedRepoUrlError, parseGithubUrl } from "./clone.js";
/** Why a repository could not be read. "not_found_or_private" is one status because GitHub answers 404 for both. */
export type RepoAccessStatus = "read" | "not_found_or_private" | "unreachable" | "too_large" | "unsupported_url";
export class RepoAccessError extends Error {
  constructor(readonly status: Exclude<RepoAccessStatus, "read">, message: string) {
    super(message);
  }
}
export interface ArchiveLimits {
  /** Largest download accepted, in bytes. */
  maxDownloadBytes: number;
  /** Largest total size of the files that are kept, in bytes. */
  maxTotalBytes: number;
  maxFiles: number;
  /** A single file larger than this is skipped, not read. */
  maxFileBytes: number;
  timeoutMs: number;
}
export const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = { maxDownloadBytes: 40 * 1024 * 1024, maxTotalBytes: 120 * 1024 * 1024, maxFiles: 8000, maxFileBytes: 1024 * 1024, timeoutMs: 45_000 };
export interface ArchiveInfo {
  method: "github-archive";
  filesKept: number;
  filesSkipped: { tooLarge: number; unsafePath: number; ignoredFolder: number };
  downloadedBytes: number;
}
const IGNORED_FOLDERS = new Set([".git", "node_modules", "vendor", "dist", "build", ".next", "target", "__pycache__", ".venv"]);
/** Reads a response body with a hard cap, so a huge archive stops early instead of filling memory. */
async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > max) throw new RepoAccessError("too_large", `The repository archive is ${Math.round(declared / 1048576)} MB, over the ${Math.round(max / 1048576)} MB limit.`);
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel();
      throw new RepoAccessError("too_large", `The repository archive is over the ${Math.round(max / 1048576)} MB limit.`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
/**
 * Downloads a public GitHub repository as a zip from codeload.github.com and unpacks only plain files into a temp folder, for static reading.
 * Nothing in it is ever run. No git program is needed. Paths that try to leave the folder, folders of dependencies and build output, and very large files are skipped
 * (and counted). Links are never created: every entry is written as an ordinary file. The caller must call cleanup().
 */
export async function fetchGithubArchive(
  url: string,
  opts: { fetchImpl?: typeof fetch; limits?: Partial<ArchiveLimits> } = {},
): Promise<{ dir: string; cleanup: () => Promise<void>; info: ArchiveInfo }> {
  const limits = { ...DEFAULT_ARCHIVE_LIMITS, ...opts.limits };
  let owner: string;
  let repo: string;
  try {
    ({ owner, repo } = parseGithubUrl(url));
  } catch (e) {
    throw new RepoAccessError("unsupported_url", e instanceof UnsupportedRepoUrlError ? e.message : "Only https://github.com/<owner>/<repo> addresses are supported.");
  }
  const f = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(`https://codeload.github.com/${owner}/${repo}/zip/HEAD`, { headers: { "user-agent": "ReAmplify-research", accept: "application/zip" }, signal: AbortSignal.timeout(limits.timeoutMs) });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new RepoAccessError("unreachable", timedOut ? `GitHub did not answer within ${Math.round(limits.timeoutMs / 1000)} seconds.` : `Could not reach GitHub: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (res.status === 404) throw new RepoAccessError("not_found_or_private", `GitHub has no public repository at ${owner}/${repo}. It does not exist or it is private.`);
  if (res.status === 403 || res.status === 429) throw new RepoAccessError("unreachable", `GitHub refused the download (HTTP ${res.status}), probably a rate limit. Retry later.`);
  if (!res.ok) throw new RepoAccessError("unreachable", `GitHub answered HTTP ${res.status}.`);
  let bytes: Uint8Array;
  try {
    bytes = await readCapped(res, limits.maxDownloadBytes);
  } catch (e) {
    if (e instanceof RepoAccessError) throw e;
    throw new RepoAccessError("unreachable", `The download from GitHub was cut off: ${e instanceof Error ? e.message : String(e)}`);
  }
  const info: ArchiveInfo = { method: "github-archive", filesKept: 0, filesSkipped: { tooLarge: 0, unsafePath: 0, ignoredFolder: 0 }, downloadedBytes: bytes.length };
  let totalBytes = 0;
  let exceeded: RepoAccessError | null = null;
  const keep = new Map<string, number>();
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        if (exceeded || file.name.endsWith("/")) return false;
        // Drop the top folder GitHub adds (owner-repo-sha/), then judge the path inside it.
        const inner = file.name.split("/").slice(1);
        if (inner.length === 0 || inner.some((s) => s === "" || s === "." || s === ".." || s.includes("\\") || s.includes("\0") || /^[A-Za-z]:/.test(s))) { info.filesSkipped.unsafePath++; return false; }
        if (inner.slice(0, -1).some((s) => IGNORED_FOLDERS.has(s))) { info.filesSkipped.ignoredFolder++; return false; }
        if (file.originalSize > limits.maxFileBytes) { info.filesSkipped.tooLarge++; return false; }
        if (keep.size >= limits.maxFiles) { exceeded = new RepoAccessError("too_large", `The repository has more than ${limits.maxFiles} files.`); return false; }
        totalBytes += file.originalSize;
        if (totalBytes > limits.maxTotalBytes) { exceeded = new RepoAccessError("too_large", `The repository holds more than ${Math.round(limits.maxTotalBytes / 1048576)} MB of readable files.`); return false; }
        keep.set(inner.join("/"), file.originalSize);
        return true;
      },
    });
  } catch (e) {
    throw new RepoAccessError("unreachable", `The archive could not be unpacked: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (exceeded) throw exceeded;
  const base = await mkdtemp(join(tmpdir(), "reamplify-repo-"));
  const root = join(base, "repo");
  await mkdir(root, { recursive: true });
  try {
    for (const [name, data] of Object.entries(files)) {
      const inner = name.split("/").slice(1).join("/");
      const target = resolve(root, inner);
      if (!target.startsWith(root + sep)) { info.filesSkipped.unsafePath++; continue; }
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, data, { mode: 0o644 });
      info.filesKept++;
    }
  } catch (e) {
    await rm(base, { recursive: true, force: true });
    throw e;
  }
  return { dir: root, cleanup: () => rm(base, { recursive: true, force: true }), info };
}