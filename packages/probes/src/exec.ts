import { spawn } from "node:child_process";
/**
 * Runs a local tool (ffmpeg, ffprobe, tesseract, yt-dlp) with an argument list, never through a shell, so no submitted text can become
 * a command. Every run has a time limit and an output cap.
 */
export class ToolError extends Error {
  constructor(message: string, readonly tool: string, readonly code: number | null, readonly stderr: string) {
    super(message);
  }
}
/** The tool is not installed. A check that needs it reports "unknown", never a failure of the submission. */
export class ToolMissingError extends ToolError {}

export interface RunOptions { timeoutMs?: number; maxBytes?: number; cwd?: string }
export async function runTool(tool: string, args: string[], o: RunOptions = {}): Promise<{ stdout: Buffer; stderr: string }> {
  const max = o.maxBytes ?? 64 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(tool, args, { shell: false, windowsHide: true, ...(o.cwd ? { cwd: o.cwd } : {}) });
    } catch (e) {
      reject(new ToolMissingError(`${tool} could not be started: ${String(e)}`, tool, null, ""));
      return;
    }
    const out: Buffer[] = [];
    let size = 0;
    let err = "";
    let overflow = false;
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new ToolError(`${tool} took longer than ${Math.round((o.timeoutMs ?? 120_000) / 1000)} seconds`, tool, null, err.slice(-2000))); }, o.timeoutMs ?? 120_000);
    child.stdout.on("data", (d: Buffer) => { size += d.length; if (size > max) { overflow = true; child.kill("SIGKILL"); } else out.push(d); });
    child.stderr.on("data", (d: Buffer) => { if (err.length < 200_000) err += d.toString(); });
    child.on("error", (e: NodeJS.ErrnoException) => { clearTimeout(timer); reject(e.code === "ENOENT" ? new ToolMissingError(`${tool} is not installed`, tool, null, "") : new ToolError(String(e), tool, null, err)); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (overflow) reject(new ToolError(`${tool} produced more than ${max} bytes`, tool, code, err.slice(-2000)));
      else if (code !== 0) reject(new ToolError(`${tool} exited with code ${code}`, tool, code, err.slice(-2000)));
      else resolve({ stdout: Buffer.concat(out), stderr: err });
    });
  });
}
/** Tool locations, overridable for the worker image or a machine where they are not on PATH. */
export const TOOLS = {
  ffmpeg: process.env.REAMPLIFY_FFMPEG ?? "ffmpeg",
  ffprobe: process.env.REAMPLIFY_FFPROBE ?? "ffprobe",
  tesseract: process.env.REAMPLIFY_TESSERACT ?? "tesseract",
  ytdlp: process.env.REAMPLIFY_YTDLP ?? "yt-dlp",
};
