import { useCallback, useEffect, useState } from "react";

/** Load data once (and on reload()), with error text for the screen. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { setErr(null); fn().then(setData, e => setErr(e.message)); }, deps); // eslint-disable-line
  useEffect(load, [load]);
  return { data, err, reload: load, setData };
}
