import { timingSafeEqual } from "node:crypto";
import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { filterYouTubeCookies } from "@reamplify/probes/cookies";
import type { SecretStore } from "./secrets.js";
/**
 * The operator's controls for the workers' secrets, used by the Operator page (#/operator):
 *   GET    /api/admin/youtube-cookies          what is stored: versions, counts, expiry dates (never values)
 *   PUT    /api/admin/youtube-cookies          save a new version from a cookies.txt; only youtube.com cookies are kept
 *   DELETE /api/admin/youtube-cookies          mark the current version deleted (the previous one becomes current)
 *   POST   /api/admin/youtube-cookies/restore  copy an earlier version forward
 *   GET    /api/admin/youtube-cookies/backup   download the current file (the only route that returns values)
 * They need the operator token (OPERATOR_TOKEN) in x-operator-token. The worker reads the current file from
 *   GET    /api/probes/secrets/youtube-cookies with the worker token (x-probes-token).
 */
export const YT_COOKIES = "youtube-cookies";
export interface AdminRouteDeps { secrets: SecretStore | null; operatorToken?: string; workerToken?: string }
const same = (given: string | undefined, want: string | undefined) => {
  if (!want) return false;
  const a = Buffer.from(given ?? ""), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
};
export function registerAdminRoutes(app: Hono, d: AdminRouteDeps): void {
  const op = (c: Context) => same(c.req.header("x-operator-token"), d.operatorToken);
  const deny = (c: Context) => c.json({ error: "The operator token is required.", code: "token_required" }, 403);
  const off = (c: Context) => c.json({ error: "Secret storage is not configured on this server (PROBES_SECRETS_KEY is not set).", code: "secrets_not_configured" }, 503);
  const store = d.secrets;
  app.get("/api/admin/youtube-cookies", async (c) => {
    if (!op(c)) return deny(c);
    if (!store) return off(c);
    const versions = await store.versions(YT_COOKIES);
    const current = versions.find((v) => !v.deletedAt) ?? null;
    return c.json({ current, versions });
  });
  app.put("/api/admin/youtube-cookies", bodyLimit({ maxSize: 512 * 1024 }), async (c) => {
    if (!op(c)) return deny(c);
    if (!store) return off(c);
    const b = z.object({ text: z.string().min(1).max(400_000), note: z.string().max(200).optional() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ error: "Send the cookies.txt contents as text." }, 400);
    const f = filterYouTubeCookies(b.data.text);
    if (!f.summary.kept) return c.json({ error: `No youtube.com cookies were found (${f.summary.dropped} other cookies, ${f.summary.malformed} unreadable lines). Export the cookies while signed in to YouTube.`, code: "no_youtube_cookies", summary: f.summary }, 422);
    if (!f.summary.loginCookies.length) return c.json({ error: "These YouTube cookies hold no sign-in (no SID, SAPISID or LOGIN_INFO). Sign in to YouTube before exporting.", code: "not_signed_in", summary: f.summary }, 422);
    const v = await store.save(YT_COOKIES, f.text, { ...f.summary, ...(b.data.note ? { note: b.data.note } : {}) });
    return c.json({ saved: v, summary: f.summary }, 201);
  });
  app.delete("/api/admin/youtube-cookies", async (c) => {
    if (!op(c)) return deny(c);
    if (!store) return off(c);
    const v = await store.remove(YT_COOKIES);
    return v === null ? c.json({ error: "Nothing is stored." }, 404) : c.json({ deleted: v });
  });
  app.post("/api/admin/youtube-cookies/restore", async (c) => {
    if (!op(c)) return deny(c);
    if (!store) return off(c);
    const b = z.object({ version: z.number().int().positive() }).safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ error: "Give the version to restore." }, 400);
    const v = await store.restore(YT_COOKIES, b.data.version);
    return v ? c.json({ restored: v }) : c.json({ error: "No such version." }, 404);
  });
  app.get("/api/admin/youtube-cookies/backup", async (c) => {
    if (!op(c)) return deny(c);
    if (!store) return off(c);
    const cur = await store.current(YT_COOKIES);
    if (!cur) return c.json({ error: "Nothing is stored." }, 404);
    c.header("content-type", "text/plain; charset=utf-8");
    c.header("content-disposition", `attachment; filename="youtube-cookies-v${cur.version.version}.txt"`);
    c.header("cache-control", "no-store");
    return c.body(cur.text);
  });
  app.get("/api/probes/secrets/youtube-cookies", async (c) => {
    if (!same(c.req.header("x-probes-token"), d.workerToken)) return c.json({ error: "The worker token is required." }, 403);
    if (!store) return off(c);
    const cur = await store.current(YT_COOKIES);
    c.header("cache-control", "no-store");
    return cur ? c.json({ text: cur.text, version: cur.version.version }) : c.json({ error: "No YouTube cookies are stored." }, 404);
  });
}
