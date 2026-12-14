/**
 * Screens text before it leaves this machine for a web search provider.
 * Search providers forbid sensitive data in queries (government ID numbers, payment cards, credentials, health data),
 * and a problem statement pasted from an interview can contain someone's email or phone number.
 * This removes patterns that look like personal identifiers or secrets. It is a safety net, not a guarantee:
 * it cannot recognise a name or a health condition.
 */

export interface Redaction {
  kind: string;
  count: number;
}

export interface ScreenedQuery {
  query: string;
  redactions: Redaction[];
}

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

const RULES: { kind: string; re: RegExp; accept?: (match: string) => boolean }[] = [
  { kind: "private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g },
  { kind: "access token or API key", re: /\b(?:AKIA[0-9A-Z]{16}|tvly-[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,})\b/g },
  { kind: "token (JWT)", re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { kind: "password", re: /\b(?:password|passwd|pwd|secret)\s*[:=]\s*\S+/gi },
  { kind: "email address", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g },
  {
    kind: "payment card number",
    re: /\b(?:\d[ -]?){13,19}\b/g,
    accept: (m) => {
      const d = m.replace(/\D/g, "");
      return d.length >= 13 && d.length <= 19 && luhn(d);
    },
  },
  { kind: "Aadhaar-style number", re: /\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g },
  { kind: "PAN-style number", re: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  { kind: "US social security number", re: /\b\d{3}-\d{2}-\d{4}\b/g },
  {
    kind: "phone number",
    re: /(?<![\w.])\+?\d[\d ()-]{8,}\d(?![\w.])/g,
    accept: (m) => {
      const digits = m.replace(/\D/g, "");
      return digits.length >= 10 && digits.length <= 15;
    },
  },
];

export function screenOutboundQuery(input: string): ScreenedQuery {
  // Bound the work: a search query is short, and a huge pasted block should not slow the screen.
  let q = input.slice(0, 4000);
  const found = new Map<string, number>();
  for (const rule of RULES) {
    q = q.replace(rule.re, (m) => {
      if (rule.accept && !rule.accept(m)) return m;
      found.set(rule.kind, (found.get(rule.kind) ?? 0) + 1);
      return "";
    });
  }
  return {
    query: q.replace(/\s+/g, " ").trim(),
    redactions: [...found.entries()].map(([kind, count]) => ({ kind, count })),
  };
}
