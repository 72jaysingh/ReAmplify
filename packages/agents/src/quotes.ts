import { normalizeWhitespace } from "@reamplify/core";

/** Strips quote marks and ellipsis so a model's decorative punctuation does not defeat matching. */
function clean(s: string): string {
  return normalizeWhitespace(s.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'")).replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
}

export interface QuoteCheck {
  ok: boolean;
  reason?: string;
}

/**
 * A quote is accepted only if it appears in the source text exactly, ignoring whitespace and curly-versus-straight quote marks.
 * Case and wording must match. A paraphrase is rejected. Very short quotes are rejected because they prove nothing.
 */
export function verifyQuote(quote: string, sourceText: string, minLength = 12): QuoteCheck {
  const q = clean(quote);
  if (q.length < minLength) return { ok: false, reason: `Quote is shorter than ${minLength} characters.` };
  const s = clean(sourceText).replace(/\s+/g, " ");
  if (q.includes("...") || q.includes("…")) {
    // Allow an ellipsis only if each fragment is itself found, in order.
    const parts = q.split(/\.\.\.|…/).map((p) => p.trim()).filter((p) => p.length >= 8);
    if (parts.length === 0) return { ok: false, reason: "Quote has no usable fragment." };
    let from = 0;
    for (const p of parts) {
      const at = s.indexOf(p, from);
      if (at < 0) return { ok: false, reason: "A quoted fragment does not appear in the source." };
      from = at + p.length;
    }
    return { ok: true };
  }
  return s.includes(q) ? { ok: true } : { ok: false, reason: "Quote does not appear in the source text." };
}
