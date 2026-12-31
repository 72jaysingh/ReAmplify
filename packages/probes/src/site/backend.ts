import { awsServiceHost, type BackendCall } from "./aws.js";

/**
 * Sorts the calls a page's own script made by fetch or XHR during the flow into classes, so "the backend works" rests on answers
 * the tools saw. Only host, method, status and path are kept: no query string, body or headers.
 */
export type CallClass = "ok" | "auth" | "rejected" | "throttled" | "server_error" | "network";
export type BackendVerdict = "failing" | "auth_wall" | "working" | "none" | "unknown";
/** A call as the flow saw it. status 0 is a request that failed without an answer. */
export interface FlowCall extends BackendCall { /** True when our own login or sign-up had already happened. */ afterLogin?: boolean }
export interface ClassifiedCall extends FlowCall { service: string | null; party: "first" | "third"; class: CallClass }
export interface BackendSummary { verdict: BackendVerdict; calls: ClassifiedCall[]; ignored: number; counts: Record<CallClass, number>; reason: string }

/** Hosts that are not the app's backend: analytics, fonts, CDNs, error trackers. Matched by suffix on a dot boundary. */
export const IGNORED_HOSTS = [
  "google-analytics.com", "analytics.google.com", "googletagmanager.com", "googleadservices.com", "doubleclick.net", "gstatic.com", "fonts.googleapis.com", "fonts.gstatic.com",
  "sentry.io", "ingest.sentry.io", "segment.io", "segment.com", "hotjar.com", "hotjar.io", "cloudflareinsights.com", "plausible.io", "posthog.com", "mixpanel.com", "amplitude.com",
  "clarity.ms", "fullstory.com", "logrocket.com", "bugsnag.com", "datadoghq.com", "newrelic.com", "nr-data.net", "cdn.jsdelivr.net", "cdnjs.cloudflare.com", "unpkg.com",
  "cloudfront.net", "fastly.net", "akamaihd.net", "vercel-insights.com", "vitals.vercel-insights.com",
];
export function isIgnoredHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return IGNORED_HOSTS.some((s) => h === s || h.endsWith(`.${s}`));
}
export function classOfStatus(status: number): CallClass {
  if (status >= 200 && status < 400) return "ok";
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "throttled";
  if (status >= 400 && status < 500) return "rejected";
  if (status >= 500 && status < 600) return "server_error";
  return "network";
}
export function classifyBackendCalls(calls: FlowCall[], ownHost: string): BackendSummary {
  const own = ownHost.toLowerCase();
  const counts: Record<CallClass, number> = { ok: 0, auth: 0, rejected: 0, throttled: 0, server_error: 0, network: 0 };
  const kept: ClassifiedCall[] = [];
  let ignored = 0;
  for (const c of calls) {
    if (isIgnoredHost(c.host)) { ignored++; continue; }
    // Only host, method, status and path are copied: nothing else a caller put on the object is kept.
    const k: ClassifiedCall = { host: c.host.toLowerCase(), method: c.method, status: c.status, path: c.path.split("?")[0]!.slice(0, 200), ...(c.afterLogin ? { afterLogin: true } : {}), service: awsServiceHost(c.host), party: c.host.toLowerCase() === own ? "first" : "third", class: classOfStatus(c.status) };
    counts[k.class]++;
    kept.push(k);
  }
  const base = { calls: kept, ignored, counts };
  if (!kept.length) return { ...base, verdict: "none", reason: "no calls to a backend were seen during the flow" };
  if (counts.server_error || counts.network) return { ...base, verdict: "failing", reason: `${counts.server_error} server error(s) and ${counts.network} unanswered call(s) among ${kept.length}` };
  const authBefore = kept.filter((c) => c.class === "auth" && !c.afterLogin).length;
  if (authBefore && !counts.ok) return { ...base, verdict: "auth_wall", reason: `${authBefore} call(s) answered 401 or 403 before any login of ours, none answered ok` };
  if (counts.ok || counts.rejected) return { ...base, verdict: "working", reason: `${counts.ok} ok, ${counts.rejected} rejected (4xx), ${counts.auth} 401/403` };
  return { ...base, verdict: "unknown", reason: counts.throttled ? "calls were throttled (429) or refused after our own login" : "only 401 or 403 answers after our own login" };
}
