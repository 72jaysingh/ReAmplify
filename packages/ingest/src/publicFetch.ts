import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parse as parseHtmlDoc } from "node-html-parser";
import { hashJson, sha256Hex } from "@reamplify/core";
import type { RawRecord } from "./types.js";

export class UnsafeUrlError extends Error {}
export class FetchRefusedError extends Error {}

export type LookupFn = (hostname: string) => Promise<string[]>;
export type FetchFn = (url: string, init: { redirect: "manual"; headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;

const defaultLookup: LookupFn = async (hostname) => (await dnsLookup(hostname, { all: true })).map((r) => r.address);

/** True for loopback, private, link-local, carrier-grade NAT, multicast and unspecified addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      a >= 224
    );
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return true;
    if (x.startsWith("::ffff:")) return isPrivateAddress(x.slice(7));
    return x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe8") || x.startsWith("fe9") || x.startsWith("fea") || x.startsWith("feb") || x.startsWith("ff");
  }
  return true;
}

/** Refuses anything that is not a public http(s) host. Checks the resolved addresses, not just the name. */
export async function assertPublicUrl(raw: string, lookup: LookupFn = defaultLookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError(`Not a valid URL: ${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UnsafeUrlError(`Only http and https are allowed (got ${url.protocol}).`);
  if (url.username || url.password) throw new UnsafeUrlError("URLs with credentials are not allowed.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new UnsafeUrlError(`Host '${host}' is not public.`);
  }
  const addresses = isIP(host) ? [host] : await lookup(host);
  if (addresses.length === 0) throw new UnsafeUrlError(`Host '${host}' did not resolve.`);
  for (const a of addresses) {
    if (isPrivateAddress(a)) throw new UnsafeUrlError(`Host '${host}' resolves to a non-public address.`);
  }
  return url;
}

/** Minimal robots.txt check for the `*` group and our own agent token. Unreadable or 5xx robots.txt means: do not fetch. */
export function robotsAllows(robotsTxt: string, path: string, agentToken: string): boolean {
  const lines = robotsTxt.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  const groups: { agents: string[]; rules: { allow: boolean; pattern: string }[] }[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const line of lines) {
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === "allow" || key === "disallow") && current) {
      current.rules.push({ allow: key === "allow", pattern: value });
      lastWasAgent = false;
    } else lastWasAgent = false;
  }
  const token = agentToken.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && token.includes(a)));
  const applicable = specific.length > 0 ? specific : groups.filter((g) => g.agents.includes("*"));
  let best: { allow: boolean; len: number } | null = null;
  for (const g of applicable) {
    for (const r of g.rules) {
      if (r.pattern === "") continue;
      const re = new RegExp("^" + r.pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
      if (re.test(path) && (!best || r.pattern.length > best.len || (r.pattern.length === best.len && r.allow))) {
        best = { allow: r.allow, len: r.pattern.length };
      }
    }
  }
  return best ? best.allow : true;
}

export interface PublicFetchOptions {
  userAgent?: string;
  fetchImpl?: FetchFn;
  lookup?: LookupFn;
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  minIntervalMs?: number;
  now?: Date;
}

const lastHit = new Map<string, number>();

async function readLimited(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new FetchRefusedError(`Response is ${declared} bytes, over the ${maxBytes} byte limit.`);
  const reader = res.body?.getReader();
  if (!reader) return await res.text();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new FetchRefusedError(`Response exceeded the ${maxBytes} byte limit.`);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * Fetches a public page for research. Static HTML only (no JavaScript is run).
 * Safety rules: public hosts only (checked after DNS and after every redirect), robots.txt respected,
 * one request per host per interval, size and time limits, text content only.
 */
export async function fetchPublicPage(rawUrl: string, options: PublicFetchOptions = {}): Promise<RawRecord> {
  const userAgent = options.userAgent ?? "ReAmplifyResearchBot/0.1 (research; respects robots.txt)";
  const fetchImpl: FetchFn = options.fetchImpl ?? ((u, init) => fetch(u, init));
  const lookup = options.lookup ?? defaultLookup;
  const maxBytes = options.maxBytes ?? 2_000_000;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxRedirects = options.maxRedirects ?? 3;
  const minInterval = options.minIntervalMs ?? 1000;
  const headers = { "user-agent": userAgent, accept: "text/html,text/plain;q=0.9" };

  let url = await assertPublicUrl(rawUrl, lookup);
  for (let hop = 0; ; hop++) {
    // robots.txt
    const robotsUrl = new URL("/robots.txt", url.origin);
    const rc = new AbortController();
    const rt = setTimeout(() => rc.abort(), timeoutMs);
    let robots = "";
    try {
      const rres = await fetchImpl(robotsUrl.toString(), { redirect: "manual", headers, signal: rc.signal });
      if (rres.status >= 500) throw new FetchRefusedError(`robots.txt returned ${rres.status}. Not fetching.`);
      if (rres.status === 200) robots = await readLimited(rres, 500_000);
      else if (rres.status === 401 || rres.status === 403) throw new FetchRefusedError(`robots.txt is ${rres.status}. Not fetching.`);
    } finally {
      clearTimeout(rt);
    }
    if (!robotsAllows(robots, url.pathname + url.search, userAgent)) {
      throw new FetchRefusedError(`robots.txt disallows fetching ${url.pathname}.`);
    }

    const wait = (lastHit.get(url.host) ?? 0) + minInterval - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastHit.set(url.host, Date.now());

    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url.toString(), { redirect: "manual", headers, signal: ac.signal });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) throw new FetchRefusedError(`Redirect without a location from ${url}.`);
        if (hop >= maxRedirects) throw new FetchRefusedError("Too many redirects.");
        url = await assertPublicUrl(new URL(loc, url).toString(), lookup);
        continue;
      }
      if (res.status !== 200) throw new FetchRefusedError(`HTTP ${res.status} from ${url.host}.`);
      const type = (res.headers.get("content-type") ?? "").toLowerCase();
      if (!type.includes("text/html") && !type.includes("text/plain")) {
        throw new FetchRefusedError(`Unsupported content type '${type || "unknown"}'. Only HTML and plain text are read.`);
      }
      const body = await readLimited(res, maxBytes);
      let title = "";
      let text = body;
      if (type.includes("text/html")) {
        const root = parseHtmlDoc(body);
        for (const el of root.querySelectorAll("script, style, noscript, template, nav, footer")) el.remove();
        title = (root.querySelector("title")?.text ?? "").trim();
        text = root.structuredText.replace(/\n{3,}/g, "\n\n").trim();
      }
      if (!text) throw new FetchRefusedError("Page has no readable text.");
      const fields = { title, text, url: url.toString() };
      const fileHash = await sha256Hex(body);
      return {
        sourceId: `web:${url.host}:${fileHash.slice(0, 12)}`,
        sourceName: title || url.host,
        sourceUrl: url.toString(),
        accessMethod: "public-fetch",
        retrievedAt: (options.now ?? new Date()).toISOString(),
        contentHash: await hashJson(fields),
        fileHash,
        rowIndex: 0,
        fields,
        licenseNote: "Public web page. Terms not reviewed.",
        flags: [],
      };
    } finally {
      clearTimeout(t);
    }
  }
}
