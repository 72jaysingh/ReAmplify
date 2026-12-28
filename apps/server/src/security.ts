import type { MiddlewareHandler } from "hono";

export const WORKSPACE_HEADER = "x-reamplify-workspace";
const WORKSPACE_SHAPE = /^ws_[A-Za-z0-9]{22,48}$/;
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Paths that change no stored data of a visitor, or carry their own secret, and so need no workspace header. */
const EXEMPT = new Set(["/api/library/collect", "/api/demo/investigate", "/api/demo/evaluate"]);

export const WORKSPACE_REQUIRED_MESSAGE =
  "This action needs the workspace code that the page keeps in your browser's local storage, and it was not sent. Reload the page and try again. Reading is still available.";

/**
 * Cross-site request forgery protection with no cookie.
 * Every request that changes data must carry the workspace code in a custom header. A page on another website cannot add a
 * custom header to a request to this site without a CORS preflight, and this server answers none, so the browser blocks it.
 * The code is also a random secret that another website cannot read, so it cannot be guessed or replayed from elsewhere.
 */
export function csrfGuard(): MiddlewareHandler {
  return async (c, next) => {
    const path = new URL(c.req.url).pathname;
    // The Live Lab changes no visitor's stored data: sync needs its own token and new evaluations are limited per address.
    if (UNSAFE_METHODS.has(c.req.method) && !EXEMPT.has(path) && !path.startsWith("/api/lab/") && !path.startsWith("/api/probes/") && !path.startsWith("/api/admin/")) {
      const ws = c.req.header(WORKSPACE_HEADER);
      if (!ws || !WORKSPACE_SHAPE.test(ws)) return c.json({ error: WORKSPACE_REQUIRED_MESSAGE, code: "workspace_required" }, 403);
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
