// Shop session token, kept in this browser. Wrapped in try: storage can be unavailable.
import { useSyncExternalStore } from "react";
import { api } from "./api";

const KEY = "kasauti.session";
const subs = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let token = read();

export function setToken(t: string | null) {
  token = t;
  try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  subs.forEach(f => f());
}
export const useToken = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => token);

/** API call as the signed-in shop; a 401 signs the shop out. */
export async function shopApi<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  try { return await api<T>(path, { ...opts, token }); }
  catch (e: any) { if (e.status === 401) setToken(null); throw e; }
}
