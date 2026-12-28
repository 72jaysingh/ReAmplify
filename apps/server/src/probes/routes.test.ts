import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { ScriptedModel } from "@reamplify/agents";
import { MemoryJobQueue } from "@reamplify/probes/jobs";
import { registerProbeRoutes } from "./routes.js";
// ScriptedModel is a test double standing in for a language model.
const TOKEN = "t".repeat(32);
function setup() {
  const app = new Hono();
  const weak = new ScriptedModel(["weak says hi"]);
  registerProbeRoutes(app, { queue: new MemoryJobQueue(), token: TOKEN, models: { weak } });
  const call = async (method: string, path: string, body?: unknown, token = TOKEN) => {
    const r = await app.request(`http://x${path}`, { method, headers: { "content-type": "application/json", ...(token ? { "x-probes-token": token } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: (await r.json()) as any };
  };
  return { call, weak };
}
describe("worker API", () => {
  it("refuses every route without the right token", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/probes/claim", { kinds: ["site"], owner: "w", leaseMs: 60_000 }, "")).status).toBe(403);
    expect((await call("POST", "/api/probes/claim", { kinds: ["site"], owner: "w", leaseMs: 60_000 }, "x".repeat(32))).status).toBe(403);
    expect((await call("POST", "/api/probes/model", { role: "weak", system: "s", user: "u" }, "")).status).toBe(403);
    const none = new Hono();
    registerProbeRoutes(none, { queue: new MemoryJobQueue(), models: {} });
    expect((await none.request("http://x/api/probes/jobs/j", { headers: { "x-probes-token": "" } })).status).toBe(403);
  });
  it("runs a job through enqueue, claim, renew, complete and reuse", async () => {
    const { call } = setup();
    const e = await call("POST", "/api/probes/jobs", { kind: "site", dedupeKey: "https://a.example", input: { url: "https://a.example" } });
    expect(e.status).toBe(201);
    const c = await call("POST", "/api/probes/claim", { kinds: ["site"], owner: "w1", leaseMs: 60_000 });
    expect(c.body.job).toMatchObject({ id: e.body.job.id, status: "running", input: { url: "https://a.example" } });
    expect((await call("POST", `/api/probes/jobs/${e.body.job.id}/renew`, { owner: "w1", leaseMs: 60_000 })).body.ok).toBe(true);
    expect((await call("POST", `/api/probes/jobs/${e.body.job.id}/complete`, { owner: "w2", result: 1 })).body.ok).toBe(false);
    expect((await call("POST", `/api/probes/jobs/${e.body.job.id}/complete`, { owner: "w1", result: { facts: [] } })).body.ok).toBe(true);
    const again = await call("POST", "/api/probes/jobs", { kind: "site", dedupeKey: "https://a.example", input: {} });
    expect(again).toMatchObject({ status: 200, body: { reused: "done" } });
    expect((await call("GET", `/api/probes/jobs/${e.body.job.id}`)).body.result).toEqual({ facts: [] });
    expect((await call("POST", "/api/probes/claim", { kinds: ["site"], owner: "w", leaseMs: 5 })).status).toBe(400);
  });
  it("calls the model the server chose for the role, with the images decoded", async () => {
    const { call, weak } = setup();
    const r = await call("POST", "/api/probes/model", { role: "weak", system: "s", user: "u", images: [{ format: "jpeg", base64: Buffer.from([1, 2, 3]).toString("base64") }] });
    expect(r.body.text).toBe("weak says hi");
    expect([...weak.requests[0]!.images![0]!.bytes]).toEqual([1, 2, 3]);
    expect((await call("POST", "/api/probes/model", { role: "strong", system: "s", user: "u" })).status).toBe(503);
    expect((await call("POST", "/api/probes/model", { role: "claude", system: "s", user: "u" })).status).toBe(400);
  });
  it("lists the history of a job key with the worker token only", async () => {
    const { call } = setup();
    await call("POST", "/api/probes/jobs", { kind: "site", dedupeKey: "https://h.example", input: {} });
    const c = await call("POST", "/api/probes/claim", { kinds: ["site"], owner: "w1", leaseMs: 60_000 });
    await call("POST", `/api/probes/jobs/${c.body.job.id}/complete`, { owner: "w1", result: { run: { ok: 1 }, images: { a: "AAAA" } } });
    const q = `/api/probes/jobs?kind=site&dedupeKey=${encodeURIComponent("https://h.example")}`;
    expect((await call("GET", q, undefined, "")).status).toBe(403);
    const r = await call("GET", q);
    expect(r.status).toBe(200);
    expect(r.body.jobs).toHaveLength(1);
    expect(r.body.jobs[0].result).toEqual({ run: { ok: 1 } });
    expect((await call("GET", "/api/probes/jobs?kind=nope&dedupeKey=x")).status).toBe(400);
  });
});
