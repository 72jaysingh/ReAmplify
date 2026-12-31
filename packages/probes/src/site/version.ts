/** Bump when what the site check measures or how it reads it changes. site-3: flow tester, wait once on 502/503/504, SVG links no longer crash the link check. Kept apart from site.ts so the server can read it without loading Playwright. */
export const SITE_PROBE_VERSION = "site-3";
