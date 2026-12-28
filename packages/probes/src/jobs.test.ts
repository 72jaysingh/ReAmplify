import { describe, expect, it } from "vitest";
import { MemoryJobQueue, backoffMs, checkPublicUrl, isPrivateAddress, runWorker, BlockedAddressError } from "./index.js";

describe("private address guard", () => {
  it("blocks loopback, private, link-local (instance metadata), carrier NAT, multicast and their IPv6 forms", () => {
    for (const ip of ["127.0.0.1", "10.2.3.4", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "169.254.170.2", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:169.254.169.254"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "52.95.110.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("checks the name after resolving it, so a public-looking name that points inside is refused", async () => {
    const resolve = async (h: string) => [{ address: h === "rebind.example" ? "10.0.0.5" : "93.184.216.34" }];
    await expect(checkPublicUrl("https://rebind.example/", resolve)).rejects.toBeInstanceOf(BlockedAddressError);
    await expect(checkPublicUrl("https://ok.example/app", resolve)).resolves.toBeInstanceOf(URL);
    for (const bad of ["http://169.254.169.254/latest/meta-data", "https://localhost/", "file:///etc/passwd", "https://user:pw@ok.example/", "https://ok.example:22/", "javascript:alert(1)"]) await expect(checkPublicUrl(bad, resolve), bad).rejects.toBeInstanceOf(BlockedAddressError);
  });
});

describe("job queue", () => {
  let clock = Date.parse("2027-01-01T00:00:00Z");
  const q = () => new MemoryJobQueue(() => new Date(clock));
  it("keeps one active job per input, and reuses a finished result unless asked not to", async () => {
    const queue = q();
    const a = await queue.enqueue("site", "https://x.example", { url: "https://x.example" });
    expect((await queue.enqueue("site", "https://x.example", {})).reused).toBe("running");
    const j = (await queue.claim(["site"], "w1", 60_000))!;
    await queue.complete(j.id, "w1", { ok: 1 });
    const again = await queue.enqueue("site", "https://x.example", {});
    expect(again).toMatchObject({ reused: "done" });
    expect(again.job.id).toBe(a.job.id);
    const fresh = await queue.enqueue("site", "https://x.example", {}, { reuseDone: false });
    expect(fresh.reused).toBeNull();
    expect(fresh.job.id).not.toBe(a.job.id);
  });
  it("gives a crashed worker's job to another worker after the lease, and the late worker cannot write", async () => {
    const queue = q();
    await queue.enqueue("video", "v1", {});
    const j = (await queue.claim(["video"], "w1", 60_000))!;
    expect(await queue.claim(["video"], "w2", 60_000)).toBeNull();
    clock += 61_000;
    const taken = (await queue.claim(["video"], "w2", 60_000))!;
    expect(taken.attempts).toBe(2);
    expect(await queue.complete(j.id, "w1", "late")).toBe(false);
    expect(await queue.renew(j.id, "w1", 60_000)).toBe(false);
    expect(await queue.complete(j.id, "w2", "good")).toBe(true);
    expect((await queue.get(j.id))!.result).toBe("good");
  });
  it("retries after a growing delay and ends as dead with the last error", async () => {
    const queue = q();
    await queue.enqueue("code", "c1", {}, { maxAttempts: 2 });
    let j = (await queue.claim(["code"], "w", 60_000))!;
    await queue.fail(j.id, "w", "build failed", backoffMs(1));
    expect(await queue.claim(["code"], "w", 60_000)).toBeNull();
    clock += backoffMs(1);
    j = (await queue.claim(["code"], "w", 60_000))!;
    await queue.fail(j.id, "w", "build failed again", backoffMs(2));
    expect(await queue.get(j.id)).toMatchObject({ status: "dead", attempts: 2, lastError: "build failed again" });
    expect([backoffMs(1), backoffMs(2), backoffMs(3), backoffMs(9)]).toEqual([30_000, 120_000, 480_000, 1_800_000]);
  });
});

describe("job history", () => {
  it("lists every attempt oldest first, keeps only {run} of a result, and is empty for an unknown key", async () => {
    let clock = Date.parse("2027-01-01T00:00:00Z");
    const queue = new MemoryJobQueue(() => new Date(clock));
    await queue.enqueue("site", "k", {});
    const a = (await queue.claim(["site"], "w", 60_000))!;
    await queue.complete(a.id, "w", { run: { status: "ok", n: 1 }, images: { shot: "AAAA" }, imagesLeftOut: 0 });
    clock += 1000;
    expect((await queue.enqueue("site", "k", {})).reused).toBe("done"); // reused: no second job
    expect(await queue.history("site", "k")).toHaveLength(1);
    clock += 1000;
    await queue.enqueue("site", "k", {}, { reuseDone: false }); // fresh run
    clock += 1000;
    const b = (await queue.claim(["site"], "w", 60_000))!;
    await queue.complete(b.id, "w", { run: { status: "ok", n: 2 }, images: { shot: "BBBB" } });
    const h = await queue.history("site", "k");
    expect(h.map((j) => j.id)).toEqual([a.id, b.id]);
    expect(h.map((j) => j.result)).toEqual([{ run: { status: "ok", n: 1 } }, { run: { status: "ok", n: 2 } }]);
    expect(JSON.stringify(h)).not.toContain("AAAA");
    expect(await queue.history("site", "unknown")).toEqual([]);
    expect(await queue.history("video", "k")).toEqual([]);
  });
});

describe("worker", () => {
  it("runs jobs of its kinds, records failures for retry, and stops when idle", async () => {
    let t = 0;
    const queue = new MemoryJobQueue(() => new Date(1_800_000_000_000 + t));
    await queue.enqueue("site", "a", { n: 1 });
    await queue.enqueue("site", "b", { n: 2 });
    await queue.enqueue("video", "v", {});
    const seen: number[] = [];
    const stats = await runWorker({
      queue, owner: "w", idleExitMs: 0, pollMs: 1, sleep: async () => { t += 1; }, now: () => t,
      handlers: { site: async (input) => { const n = (input as { n: number }).n; seen.push(n); if (n === 2) throw new Error("boom"); return { n }; } },
    });
    expect(seen).toEqual([1, 2]);
    expect(stats).toEqual({ done: 1, failed: 1, lostLease: 0 });
    const video = await queue.claim(["video"], "other", 1000);
    expect(video?.kind).toBe("video");
  });
});
