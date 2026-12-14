import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

export const CSRF_COOKIE = "reamplify_csrf";
export const CSRF_HEADER = "x-csrf-token";
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Paths that change no data and so need no token. */
// The collect route carries no cookies and checks its own secret header instead.
const EXEMPT = new Set(["/api/csrf/clear", "/api/library/collect", "/api/demo/investigate", "/api/demo/evaluate"]);

export const COOKIES_REQUIRED_MESSAGE =
  "This action needs the necessary cookie, which was not sent. If you rejected cookies, change your choice in Cookie settings. Reading is still available.";

function isHttps(c: Context): boolean {
  return c.req.url.startsWith("https://") || c.req.header("x-forwarded-proto") === "https";
}

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Cross-site request forgery protection with a double-submit token.
 * The server sets one HttpOnly, SameSite=Strict cookie (a strictly necessary cookie) and hands the same value to the page
 * in a JSON body that only a same-origin script can read. Every request that changes data must send the value back in a header.
 * Without the cookie, the request is refused: this is what makes "reject cookies" a real block and not just a hidden button.
 */
export function csrfRoutes(app: { get: Function; post: Function }): void {
  app.get("/api/csrf", (c: Context) => {
    let token = getCookie(c, CSRF_COOKIE);
    if (!token || !TOKEN_SHAPE.test(token)) {
      token = randomBytes(32).toString("base64url");
      setCookie(c, CSRF_COOKIE, token, { path: "/", httpOnly: true, sameSite: "Strict", secure: isHttps(c) });
    }
    c.header("cache-control", "no-store");
    return c.json({ token });
  });
  // Lets the page remove the cookie when the user withdraws consent. It changes no data, so it needs no token.
  app.post("/api/csrf/clear", (c: Context) => {
    deleteCookie(c, CSRF_COOKIE, { path: "/" });
    c.header("cache-control", "no-store");
    return c.json({ ok: true });
  });
}

export function csrfGuard(): MiddlewareHandler {
  return async (c, next) => {
    if (UNSAFE_METHODS.has(c.req.method) && !EXEMPT.has(new URL(c.req.url).pathname)) {
      const cookie = getCookie(c, CSRF_COOKIE);
      const header = c.req.header(CSRF_HEADER);
      if (!cookie || !header || !TOKEN_SHAPE.test(cookie) || !sameToken(cookie, header)) {
        return c.json({ error: COOKIES_REQUIRED_MESSAGE, code: "cookies_required" }, 403);
      }
    }
    await next();
  };
}

/**
 * Response headers that limit what a page can load and do. The app loads nothing from other origins,
 * so the policy allows only itself. `style-src 'unsafe-inline'` is needed for the React style attributes.
 */
export function securityHeaders(): MiddlewareHandler {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  return async (c, next) => {
    await next();
    const h = c.res.headers;
    h.set("content-security-policy", csp);
    h.set("x-content-type-options", "nosniff");
    h.set("x-frame-options", "DENY");
    h.set("referrer-policy", "no-referrer");
    h.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
    h.set("cross-origin-opener-policy", "same-origin");
    if (c.req.url.startsWith("https://")) h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  };
}
