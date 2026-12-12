export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly issues?: { path: string; message: string }[]) {
    super(message);
  }
}

export async function api<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, headers: { "content-type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  } catch {
    throw new ApiError("Cannot reach the local server. Start it with: npm run start -w @reamplify/server", 0);
  }
  const json = (await res.json().catch(() => null)) as { error?: string; issues?: { path: string; message: string }[] } | null;
  if (!res.ok) throw new ApiError(json?.error ?? `Request failed (${res.status})`, res.status, json?.issues);
  return json as T;
}

export function describeError(e: unknown): string {
  if (e instanceof ApiError) {
    const issues = e.issues?.length ? ` ${e.issues.map((i) => `${i.path || "request"}: ${i.message}`).join("; ")}` : "";
    return `${e.message}${issues}`;
  }
  return e instanceof Error ? e.message : String(e);
}
