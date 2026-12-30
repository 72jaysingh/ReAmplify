import type { CorpusItem } from "@reamplify/ingest";
import type { BuilderSubmission } from "@reamplify/ingest";
/**
 * Live Lab entries as shared-library items, under the source label "livelab". Each item is the entry's own account of its problem, a short
 * excerpt with a link back to the project page, no author. Likes, comments and views are not carried over.
 * These items are the teams' own words. They are searchable in the library, and they are never offered to an evaluation as independent evidence.
 */
export const LIVE_LAB_SOURCE = "livelab" as const;
export const LIVE_LAB_TERMS = "The team's own public write-up on AWS Builder Center (Amplify Your Ideas hackathon), shortened and linked to the original. The team's words, not independent evidence.";
const MAX = 600;
/** Headings that introduce the problem, best first. */
const WANTED: RegExp[] = [/^the problem\b/, /^problem\b/, /^the pain\b/, /^why it matters\b/, /^why\b/, /^motivation\b/, /^background\b/, /^overview\b/, /^the idea\b/];
function plain(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>]+/g, "")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return (end > max * 0.5 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")).trimEnd() + "\u2026").trim();
}
/** The part of a write-up that states the problem: the section headed "The problem" (or the nearest equivalent), else the first paragraph with real text. */
export function problemExcerpt(description: string, max = MAX): string {
  const lines = description.replace(/\r\n/g, "\n").split("\n");
  const sections: { title: string; body: string[] }[] = [{ title: "", body: [] }];
  for (const line of lines) {
    const h = /^\s{0,3}#{1,4}\s*(.+?)\s*#*\s*$/.exec(line) ?? /^\s*\*\*([^*]{3,70})\*\*\s*$/.exec(line);
    if (h) sections.push({ title: plain(h[1]!).toLowerCase(), body: [] });
    else sections[sections.length - 1]!.body.push(line);
  }
  for (const want of WANTED) {
    const s = sections.find((x) => want.test(x.title) && plain(x.body.join(" ")).length >= 40);
    if (s) return clip(plain(s.body.join(" ")), max);
  }
  const first = description.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((p) => (/^\s*#/.test(p) ? "" : plain(p))).find((p) => p.length >= 60);
  return first ? clip(first, max) : "";
}
async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** The library item for a Live Lab entry, or null when the write-up has no problem text to file. */
export async function toLibraryItem(s: BuilderSubmission, retrievedAt: string): Promise<CorpusItem | null> {
  const excerpt = problemExcerpt(s.description);
  if (excerpt.length < 40) return null;
  return {
    id: `livelab:${s.id}`,
    source: LIVE_LAB_SOURCE,
    externalId: s.id,
    url: s.projectUrl,
    title: s.title,
    excerpt,
    tags: s.categories,
    signals: {},
    postedAt: s.publishedAt ?? retrievedAt,
    retrievedAt,
    contentHash: (await sha256(`${s.title}\n${excerpt}`)).slice(0, 32),
    termsNote: LIVE_LAB_TERMS,
  };
}
/** Evidence for a problem must come from outside the team that wrote it, so the Live Lab's own entries are left out wherever posts are used as evidence. */
export const independentOnly = <T extends { source: string }>(items: T[]): T[] => items.filter((i) => i.source !== LIVE_LAB_SOURCE);