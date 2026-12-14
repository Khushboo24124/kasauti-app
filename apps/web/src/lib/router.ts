// Tiny client router: path state shared by every screen.
import { useSyncExternalStore } from "react";
const subs = new Set<() => void>();
window.addEventListener("popstate", () => subs.forEach(f => f()));
export function go(path: string) { history.pushState(null, "", path); window.scrollTo(0, 0); subs.forEach(f => f()); }
export const usePath = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => location.pathname);
