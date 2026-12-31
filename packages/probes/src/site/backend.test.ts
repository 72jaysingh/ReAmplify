import { describe, expect, it } from "vitest";
import { classifyBackendCalls, classOfStatus, type FlowCall } from "./backend.js";

const call = (host: string, status: number, extra: Partial<FlowCall> = {}): FlowCall => ({ host, method: "POST", status, path: "/api/x", ...extra });
const OWN = "app.example.org";
describe("backend call classification", () => {
  it("classes by status", () => {
    expect([200, 204, 302, 401, 403, 404, 409, 422, 429, 500, 503, 0].map(classOfStatus)).toEqual(["ok", "ok", "ok", "auth", "auth", "rejected", "rejected", "rejected", "throttled", "server_error", "server_error", "network"]);
  });
  it("skips analytics, fonts, CDN and error trackers and labels AWS hosts", () => {
    const s = classifyBackendCalls([call("www.google-analytics.com", 200), call("fonts.googleapis.com", 200), call("o1.ingest.sentry.io", 500), call("abc123.execute-api.us-east-1.amazonaws.com", 200)], OWN);
    expect(s.ignored).toBe(3);
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]).toMatchObject({ service: "execute-api", party: "third", class: "ok" });
    expect(s.verdict).toBe("working");
  });
  it("a host that only ends in an ignored name is not ignored", () => {
    expect(classifyBackendCalls([call("notsentry.io", 500)], OWN).verdict).toBe("failing");
  });
  it("failing: a 5xx or an unanswered call", () => {
    expect(classifyBackendCalls([call(OWN, 200), call(OWN, 500)], OWN).verdict).toBe("failing");
    expect(classifyBackendCalls([call(OWN, 200), call(OWN, 0)], OWN).verdict).toBe("failing");
  });
  it("working: ok answers, with rejected 4xx not counted as a server fault", () => {
    const s = classifyBackendCalls([call(OWN, 200), call(OWN, 404), call(OWN, 422)], OWN);
    expect(s.verdict).toBe("working");
    expect(s.counts.rejected).toBe(2);
    expect(s.calls[0]!.party).toBe("first");
  });
  it("auth_wall: only 401/403 before our own login", () => {
    expect(classifyBackendCalls([call(OWN, 401)], OWN).verdict).toBe("auth_wall");
    expect(classifyBackendCalls([call(OWN, 401), call(OWN, 200)], OWN).verdict).toBe("working");
  });
  it("none: no calls is a static app, not a failure", () => {
    expect(classifyBackendCalls([], OWN).verdict).toBe("none");
    expect(classifyBackendCalls([call("www.googletagmanager.com", 200)], OWN).verdict).toBe("none");
  });
  it("unknown: only throttled, or 401/403 after our own login", () => {
    expect(classifyBackendCalls([call(OWN, 429)], OWN).verdict).toBe("unknown");
    expect(classifyBackendCalls([call(OWN, 403, { afterLogin: true })], OWN).verdict).toBe("unknown");
  });
  it("keeps no query string, body or headers", () => {
    const dirty = { ...call(OWN, 200, { path: "/api/x?token=SECRET" }), body: "SECRET", headers: { authorization: "SECRET" } } as FlowCall;
    const s = classifyBackendCalls([dirty], OWN);
    expect(JSON.stringify(s)).not.toContain("SECRET");
    expect(s.calls[0]!.path).toBe("/api/x");
  });
});
