/**
 * YouTube cookies for the video worker (yt-dlp --cookies). A browser export usually holds every site's cookies, including sign-in
 * sessions for other accounts; only YouTube's are needed, so everything else is dropped before anything is stored.
 * Values are never logged or returned by these functions' summaries: only domains, names and expiry dates.
 */
export interface CookieRow { domain: string; httpOnly: boolean; includeSubdomains: boolean; path: string; secure: boolean; expires: number; name: string; value: string }
const ALLOWED = /(^|\.)youtube\.com$/i;
const LOGIN = new Set(["SID", "HSID", "SSID", "SAPISID", "__Secure-1PSID", "__Secure-3PSID", "LOGIN_INFO"]);

/** Parses the Netscape cookies.txt format (tab separated; "#HttpOnly_" marks HttpOnly lines). Malformed lines are counted, not guessed. */
export function parseCookies(text: string): { rows: CookieRow[]; malformed: number } {
  const rows: CookieRow[] = [];
  let malformed = 0;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line || (line.startsWith("#") && !line.startsWith("#HttpOnly_"))) continue;
    const c = raw.replace(/\r/g, "").split("\t");
    if (c.length < 7 || !/^-?\d+$/.test(c[4]!.trim())) { malformed++; continue; }
    const httpOnly = c[0]!.startsWith("#HttpOnly_");
    rows.push({ domain: c[0]!.replace(/^#HttpOnly_/, "").trim(), httpOnly, includeSubdomains: c[1]!.trim().toUpperCase() === "TRUE", path: c[2]!.trim() || "/", secure: c[3]!.trim().toUpperCase() === "TRUE", expires: Number(c[4]!.trim()), name: c[5]!, value: c.slice(6).join("\t") });
  }
  return { rows, malformed };
}
export function formatCookies(rows: CookieRow[]): string {
  return ["# Netscape HTTP Cookie File", "# YouTube cookies only, filtered by ReAmplify", ...rows.map((r) => [`${r.httpOnly ? "#HttpOnly_" : ""}${r.domain}`, r.includeSubdomains ? "TRUE" : "FALSE", r.path, r.secure ? "TRUE" : "FALSE", String(r.expires), r.name, r.value].join("\t"))].join("\n") + "\n";
}
export interface CookieSummary { kept: number; dropped: number; droppedDomains: string[]; malformed: number; loginCookies: string[]; earliestExpiry: string | null; latestExpiry: string | null; sessionOnly: number; expiredNow: number }
/** Keeps only youtube.com cookies. The summary carries names and dates, never values. */
export function filterYouTubeCookies(text: string, now: Date = new Date()): { text: string; summary: CookieSummary } {
  const { rows, malformed } = parseCookies(text);
  const keep = rows.filter((r) => ALLOWED.test(r.domain.replace(/^\./, "")));
  const drop = rows.filter((r) => !keep.includes(r));
  const t = Math.floor(now.getTime() / 1000);
  const dated = keep.filter((r) => r.expires > 0).map((r) => r.expires).sort((a, b) => a - b);
  const iso = (s: number | undefined) => (s ? new Date(s * 1000).toISOString() : null);
  return {
    text: formatCookies(keep),
    summary: { kept: keep.length, dropped: drop.length, droppedDomains: [...new Set(drop.map((r) => r.domain))].slice(0, 50), malformed, loginCookies: [...new Set(keep.filter((r) => LOGIN.has(r.name)).map((r) => r.name))], earliestExpiry: iso(dated[0]), latestExpiry: iso(dated.at(-1)), sessionOnly: keep.filter((r) => r.expires === 0).length, expiredNow: keep.filter((r) => r.expires > 0 && r.expires < t).length },
  };
}
