import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const GITHUB_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

export class UnsupportedRepoUrlError extends Error {}

/** Only public GitHub repositories over https are accepted. Anything else is refused before git runs. */
export function parseGithubUrl(url: string): { owner: string; repo: string; cloneUrl: string } {
  const m = GITHUB_URL.exec(url.trim());
  if (!m || m[1] === "." || m[1] === ".." || m[2] === "." || m[2] === "..") {
    throw new UnsupportedRepoUrlError("Only https://github.com/<owner>/<repo> URLs are supported.");
  }
  return { owner: m[1] as string, repo: m[2] as string, cloneUrl: `https://github.com/${m[1]}/${m[2]}.git` };
}

/**
 * Shallow-clones a public GitHub repository into a temp folder for static reading.
 * No prompts, no hooks, no symlinks, no submodules, no LFS. The caller must call `cleanup()`.
 */
export async function cloneGithubRepo(url: string, timeoutMs = 120_000): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const { cloneUrl } = parseGithubUrl(url);
  const dir = await mkdtemp(join(tmpdir(), "reamplify-repo-"));
  const target = join(dir, "repo");
  const args = [
    "-c", "core.symlinks=false",
    "-c", "core.fsmonitor=false",
    "-c", "filter.lfs.required=false",
    "-c", "protocol.file.allow=never",
    "clone", "--depth", "1", "--no-tags", "--single-branch", "--no-recurse-submodules", cloneUrl, target,
  ];
  try {
    await new Promise<void>((resolve, reject) => {
      execFile("git", args, { timeout: timeoutMs, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1" }, windowsHide: true }, (err, _out, stderr) => {
        if (err) reject(new Error(`git clone failed: ${(stderr || err.message).toString().slice(0, 300)}`));
        else resolve();
      });
    });
    await rm(join(target, ".git"), { recursive: true, force: true });
  } catch (e) {
    await rm(dir, { recursive: true, force: true });
    throw e;
  }
  return { dir: target, cleanup: () => rm(dir, { recursive: true, force: true }) };
}
