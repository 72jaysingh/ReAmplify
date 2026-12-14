import { CookiesRequiredError, requireNecessary } from "./consent";
import { currentConsent, getWorkspaceId } from "./consentStore";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly issues?: { path: string; message: string }[]) {
    super(message);
  }
}

let csrfToken: string | null = null;

async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  let res: Response;
  try {
    res = await fetch("/api/csrf", { credentials: "same-origin" });
  } catch {
    throw new ApiError("Cannot reach the local server. Start it with: npm start", 0);
  }
  if (!res.ok) throw new ApiError(`Could not start a secure session (${res.status}).`, res.status);
  csrfToken = ((await res.json()) as { token: string }).token;
  return csrfToken;
}

type Body = { error?: string; code?: string; issues?: { path: string; message: string }[] } | null;

/**
 * Reads need nothing. Anything that changes data needs the necessary cookie:
 * the request is refused here when the user rejected cookies, and the server refuses it too if the cookie does not arrive.
 */
export async function api<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const writes = method !== "GET";
  if (writes) requireNecessary(currentConsent());

  const send = async (): Promise<Response> => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    const ws = getWorkspaceId();
    if (ws) headers["x-reamplify-workspace"] = ws;
    if (writes) headers["x-csrf-token"] = await getCsrfToken();
    try {
      return await fetch(path, { method, credentials: "same-origin", headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    } catch {
      throw new ApiError("Cannot reach the local server. Start it with: npm start", 0);
    }
  };

  let res = await send();
  let json = (await res.clone().json().catch(() => null)) as Body;
  if (writes && res.status === 403 && json?.code === "cookies_required") {
    // The token may be stale (server restarted, cookie expired). Get a fresh one and try once more.
    csrfToken = null;
    res = await send();
    json = (await res.clone().json().catch(() => null)) as Body;
    if (res.status === 403 && json?.code === "cookies_required") throw new CookiesRequiredError("server");
  }
  if (!res.ok) throw new ApiError(json?.error ?? `Request failed (${res.status})`, res.status, json?.issues);
  return json as T;
}

/** The header that tells the server which saved work is this browser's. For requests made without the api() helper. */
export function workspaceHeaders(): Record<string, string> {
  const ws = getWorkspaceId();
  return ws ? { "x-reamplify-workspace": ws } : {};
}
/** Forget the cached token, for example after consent was withdrawn. */
export function forgetCsrfToken(): void {
  csrfToken = null;
}

export function describeError(e: unknown): string {
  if (e instanceof CookiesRequiredError) return e.message;
  if (e instanceof ApiError) {
    const issues = e.issues?.length ? ` ${e.issues.map((i) => `${i.path || "request"}: ${i.message}`).join("; ")}` : "";
    return `${e.message}${issues}`;
  }
  return e instanceof Error ? e.message : String(e);
}
