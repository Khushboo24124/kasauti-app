// The signed-in shop (name, demo flag), loaded once per session and shared.
import { useEffect, useState } from "react";
import { shopApi, useToken } from "./session";

type ShopInfo = { name: string; isDemo: boolean; city: string };
const cache = new Map<string, ShopInfo>();
export function useShop(): ShopInfo | null {
  const token = useToken();
  const [shop, setShop] = useState<ShopInfo | null>(token ? cache.get(token) ?? null : null);
  useEffect(() => {
    if (!token || cache.has(token)) return;
    shopApi("/shop/settings").then(v => { cache.set(token, v.shop); setShop(v.shop); }).catch(() => {});
  }, [token]);
  return shop;
}
