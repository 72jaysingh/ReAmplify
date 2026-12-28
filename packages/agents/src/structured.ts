import { z } from "zod";
import type { ModelPort, ModelRequest } from "./model.js";

export class StructuredOutputError extends Error {
  constructor(message: string, readonly attempts: { text: string; error: string }[]) {
    super(message);
  }
}

/**
 * Models quoting code often put raw tabs and line breaks inside JSON strings, which JSON does not allow.
 * This escapes control characters only while inside a string, so the reply's content is unchanged.
 */
export function escapeControlCharsInStrings(text: string): string {
  let out = "";
  let inString = false;
  let escape = false;
  for (const ch of text) {
    if (inString) {
      // A backslash followed by anything JSON does not define (a regex such as \d, a Windows path) is a literal backslash: models quote code
      // like this inside a reply, and one such quote used to fail a whole claim check ("Bad escaped character", seen 2026-12-27).
      if (escape) { escape = false; out += "\"\\/bfnrtu".includes(ch) ? `\\${ch}` : `\\\\${ch}`; continue; }
      if (ch === "\\") { escape = true; continue; }
      if (ch === '"') { inString = false; out += ch; continue; }
      const code = ch.charCodeAt(0);
      if (code < 0x20) { out += ch === "\n" ? "\\n" : ch === "\r" ? "\\r" : ch === "\t" ? "\\t" : `\\u${code.toString(16).padStart(4, "0")}`; continue; }
      out += ch;
      continue;
    }
    if (ch === '"') inString = true;
    out += ch;
  }
  return out;
}
/** Pulls the first JSON object out of a reply, tolerating code fences, stray text around it, and raw control characters inside strings. */
export function extractJson(text: string): unknown {
  const raw = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const trimmed = escapeControlCharsInStrings(raw);
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through to brace matching
  }
  const start = trimmed.indexOf("{");
  if (start < 0) throw new Error("No JSON object found.");
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return JSON.parse(trimmed.slice(start, i + 1));
    }
  }
  throw new Error("Unbalanced JSON object.");
}

/**
 * An optional text field in a model's reply. Models write `null` for a field they have nothing to put in (a feature that is not found has
 * no file to cite), and `null` means "absent" here. A plain `z.string().optional()` rejects null, and every retry then repeats the same
 * reply (seen 2026-12-27: "fileId: expected string, received null" failed a claim check three times in a row).
 */
export const optionalText = () => z.string().nullish().transform((v) => v ?? undefined);

export interface StructuredResult<T> {
  value: T;
  modelId: string;
  attempts: number;
}

/**
 * Calls the model and validates the reply against a schema. On failure it sends the validation errors back
 * once per retry. A reply that never validates is an error, never a guess.
 */
export async function generateStructured<S extends z.ZodType>(
  model: ModelPort,
  request: ModelRequest,
  schema: S,
  maxAttempts = 3,
): Promise<StructuredResult<z.infer<S>>> {
  const log: { text: string; error: string }[] = [];
  let user = request.user;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await model.generate({ ...request, user });
    try {
      const parsed = schema.safeParse(extractJson(res.text));
      if (parsed.success) return { value: parsed.data as z.infer<S>, modelId: res.modelId, attempts: attempt };
      const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
      log.push({ text: res.text, error: issues });
      user = `${request.user}\n\nYour previous reply was rejected: ${issues}\nReturn one corrected JSON object only.`;
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      log.push({ text: res.text, error });
      user = `${request.user}\n\nYour previous reply was rejected: ${error}\nReturn one valid JSON object only.`;
    }
  }
  throw new StructuredOutputError(`Model reply did not validate after ${maxAttempts} attempts: ${log.at(-1)?.error}`, log);
}
