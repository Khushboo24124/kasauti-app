// Customer app session (separate from the shop's), kept in this browser.
import { useSyncExternalStore } from "react";
import { api } from "./api";

const KEY = "kasauti.customer";
const subs = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let token = read();

export function setCustToken(t: string | null) {
  token = t;
  try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  subs.forEach(f => f());
}
export const useCustToken = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => token);

/** API call as the signed-in customer; a 401 signs them out. */
export async function custApi<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  try { return await api<T>(path, { ...opts, token }); }
  catch (e: any) { if (e.status === 401) setCustToken(null); throw e; }
}
