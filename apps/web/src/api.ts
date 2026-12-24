import { getWorkspaceId } from "./browserStore";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly issues?: { path: string; message: string }[]) {
    super(message);
  }
}

type Body = { error?: string; code?: string; issues?: { path: string; message: string }[] } | null;

/**
 * Every request carries the workspace code in a header. The server also requires it on anything that changes data,
 * which is what stops another website from making this browser send such a request. No cookie is involved.
 */
export async function api<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json", "x-reamplify-workspace": getWorkspaceId() };
  let res: Response;
  try {
    res = await fetch(path, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  } catch {
    throw new ApiError("Cannot reach the local server. Start it with: npm start", 0);
  }
  const json = (await res.clone().json().catch(() => null)) as Body;
  if (!res.ok) throw new ApiError(json?.error ?? `Request failed (${res.status})`, res.status, json?.issues);
  return json as T;
}

/** The header that tells the server which saved work is this browser's. For requests made without the api() helper. */
export function workspaceHeaders(): Record<string, string> {
  return { "x-reamplify-workspace": getWorkspaceId() };
}

export function describeError(e: unknown): string {
  if (e instanceof ApiError) {
    const issues = e.issues?.length ? ` ${e.issues.map((i) => `${i.path || "request"}: ${i.message}`).join("; ")}` : "";
    return `${e.message}${issues}`;
  }
  return e instanceof Error ? e.message : String(e);
}
