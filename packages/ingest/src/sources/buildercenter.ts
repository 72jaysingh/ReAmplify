/**
 * AWS Builder Center hackathon submissions, read from the public JSON endpoint the Builder Center site itself uses
 * (the same mechanism as the owner's DeadCode tracker). No sign-in and no cookies.
 *
 * Deliberately NOT returned: likes, comments, views or any other engagement figure. They must never influence an evaluation,
 * and the safest way to keep them out of scoring is to never read them into ReAmplify at all.
 */
export const AMPLIFY_YOUR_IDEAS_ID = "f6996585-e410-3e91-911c-cffaf779e7ae";
/** The hackathon's five category tags, as published on its page. */
export const AYI_CATEGORIES = ["workplace-efficiency", "daily-life-enhancement", "commercial-potential", "social-good", "personal-expression"] as const;

export interface BuilderSubmission {
  /** Stable id: Builder Center's submissionId without the "/content/" prefix. */
  id: string;
  title: string;
  authorName: string;
  authorAlias: string | null;
  /** Only the hackathon's category tags. Other tags are dropped. */
  categories: string[];
  /** Every tag on the project, as published. */
  tags: string[];
  githubUrl: string | null;
  liveUrl: string | null;
  /** First YouTube, Vimeo, Facebook Video or Youku link in the description, if any. */
  videoUrl: string | null;
  /** The public project page on Builder Center. Preserved so every record links back to its original. */
  projectUrl: string;
  description: string;
  publishedAt: string | null;
  /** When Builder Center last recorded a change to the project. */
  updatedAt: string | null;
}

export type BuilderFetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const VIDEO_LINK = /https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be|vimeo\.com|facebook\.com\/[^\s)]*video|fb\.watch|v\.youku\.com|youku\.com)[^\s)"'\]>]*/i;

function slugify(text: string): string {
  return text
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-");
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
/** The endpoint sends dates as epoch milliseconds (checked 2026-12-26); an ISO string is accepted too. */
function isoDate(v: unknown): string | null {
  const d = typeof v === "number" ? new Date(v) : typeof v === "string" && v.trim() ? new Date(/^\d+$/.test(v.trim()) ? Number(v) : v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

/**
 * The first web address in a free-text link field. Builder Center lets people paste several links into one field,
 * separated by commas, spaces, newlines, semicolons or pipes. Returns null when no token is an http(s) address with a host.
 */
export function firstWebLink(text: string | null): string | null {
  if (!text) return null;
  for (const token of text.split(/[\s,;|]+/)) {
    const t = token.replace(/[)\]>.,;]+$/, "");
    try {
      const u = new URL(t);
      if ((u.protocol === "http:" || u.protocol === "https:") && u.hostname) return t;
    } catch { /* not an address */ }
  }
  return null;
}
/** Maps one raw submission from the endpoint. Returns null for a record without an id. */
export function toBuilderSubmission(raw: Record<string, unknown>): BuilderSubmission | null {
  const rawId = str(raw.submissionId);
  if (!rawId) return null;
  const id = rawId.replace(/^\/content\//, "");
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(id)) return null;
  const author = (raw.author && typeof raw.author === "object" ? raw.author : {}) as Record<string, unknown>;
  const title = str(raw.title) ?? "Untitled";
  const tags = Array.isArray(raw.tags) ? raw.tags.filter((t): t is string => typeof t === "string") : [];
  const description = typeof raw.markdownDescription === "string" ? raw.markdownDescription : "";
  const slug = slugify(title);
  return {
    id,
    title,
    authorName: str(author.preferredName) ?? str(author.alias) ?? "Unknown",
    authorAlias: str(author.alias),
    categories: tags.filter((t) => (AYI_CATEGORIES as readonly string[]).includes(t)),
    tags,
    githubUrl: str(raw.githubLink),
    liveUrl: firstWebLink(str(raw.liveDemoLink)),
    videoUrl: description.match(VIDEO_LINK)?.[0] ?? null,
    projectUrl: `https://builder.aws.com/project/${id}${slug ? `/${slug}` : ""}`,
    description,
    publishedAt: isoDate(raw.publishedAt),
    updatedAt: isoDate(raw.updatedAt),
  };
}

export interface FetchSubmissionsOptions {
  hackathonId?: string;
  fetchFn?: BuilderFetchLike;
  /** Pause between pages, to stay gentle with the endpoint. */
  delayMs?: number;
  pageSize?: number;
  /** Guards against a cursor that never ends. */
  maxPages?: number;
}

/** Reads every submission of a hackathon, following the cursor, de-duplicated by id. Throws if a page fails, so a sync never mistakes a failure for an empty list. */
export async function fetchHackathonSubmissions(o: FetchSubmissionsOptions = {}): Promise<BuilderSubmission[]> {
  const fetchFn = o.fetchFn ?? (globalThis.fetch as unknown as BuilderFetchLike);
  const base = `https://api.builder.aws.com/cs/submissions/parent/${o.hackathonId ?? AMPLIFY_YOUR_IDEAS_ID}`;
  const out: BuilderSubmission[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < (o.maxPages ?? 100); page++) {
    const params = new URLSearchParams({ pageSize: String(o.pageSize ?? 50), parentContentType: "HACKATHON" });
    if (cursor) params.set("cursor", cursor);
    const res = await fetchFn(`${base}?${params}`, { headers: { Accept: "application/json", "User-Agent": "ReAmplify-LiveLab/1.0 (+https://reamplify.amplify.app)" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Builder Center answered ${res.status} for page ${page + 1}.`);
    const data = (await res.json()) as { submissions?: unknown[]; cursor?: unknown };
    const batch = Array.isArray(data.submissions) ? data.submissions : [];
    let fresh = 0;
    for (const raw of batch) {
      if (!raw || typeof raw !== "object") continue;
      const s = toBuilderSubmission(raw as Record<string, unknown>);
      if (!s || seen.has(s.id)) continue;
      seen.add(s.id);
      out.push(s);
      fresh++;
    }
    cursor = typeof data.cursor === "string" && data.cursor ? data.cursor : null;
    if (!cursor || fresh === 0) break;
    if (o.delayMs !== 0) await new Promise((r) => setTimeout(r, o.delayMs ?? 1000));
  }
  return out;
}
