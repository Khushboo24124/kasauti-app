// Fetch wrapper for the Kasauti API. Errors carry the server's message and the field it refers to.
export class ApiError extends Error { constructor(public status: number, message: string, public field?: string) { super(message); } }

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let r: Response;
  try { r = await fetch(`/api${path}`, { method: opts.method ?? (opts.body ? "POST" : "GET"), headers, body: opts.body ? JSON.stringify(opts.body) : undefined }); }
  catch { throw new ApiError(0, "No internet connection. Please try again."); }
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j.error ?? "Something went wrong", j.field);
  return j as T;
}
