// The shop's own numbers: today's rates and the deductions/loan terms that appear as lines on every report.
import { Hono } from "hono";
import type { AppEnv, Shop } from "../env";
import { HttpError, text } from "../lib/http";
import { bp, paise, fmtBp, fmtPaise, parseDec } from "../domain/units";

export const settings = new Hono<AppEnv>();

const view = (s: Shop) => ({
  shop: { name: s.name, ownerName: s.owner_name, phone: s.phone, city: s.city, gstin: s.gstin, bisReg: s.bis_reg, isDemo: s.is_demo },
  rates: { sell24: s.sell_rate24_paise != null ? fmtPaise(s.sell_rate24_paise) : null, buy24: s.buy_rate24_paise != null ? fmtPaise(s.buy_rate24_paise) : null, setAt: s.rate_set_at },
  terms: {
    meltLossMgPerG: s.melt_loss_mg_per_g, refiningPct: fmtBp(BigInt(s.refining_bp)), marginPct: fmtBp(BigInt(s.margin_bp)),
    makingPct: fmtBp(BigInt(s.making_bp)), ltvPct: fmtBp(BigInt(s.ltv_bp)), interestPctMonth: fmtBp(BigInt(s.interest_bp_month)),
  },
});

settings.get("/", c => c.json(view(c.get("shop"))));

settings.put("/rates", async c => {
  const b = await c.req.json().catch(() => ({}));
  const sell = paise(b.sell24, "sell24", { min: 100000n, max: 10_000_000n });
  const buy = paise(b.buy24, "buy24", { min: 100000n, max: 10_000_000n });
  if (buy > sell) throw new HttpError(400, "buying rate cannot be above the selling rate", "buy24");
  const [s] = await c.get("sql")`update shops set sell_rate24_paise = ${sell}, buy_rate24_paise = ${buy}, rate_set_at = now() where id = ${c.get("shop").id} returning *`;
  return c.json(view(s as Shop));
});

settings.put("/terms", async c => {
  const b = await c.req.json().catch(() => ({}));
  const t = {
    melt: Number(parseDec(b.meltLossMgPerG, 0, "meltLossMgPerG", { max: 100n })),
    refining: Number(bp(b.refiningPct, "refiningPct", { max: 1000n })),
    margin: Number(bp(b.marginPct, "marginPct", { max: 2000n })),
    making: Number(bp(b.makingPct, "makingPct", { max: 5000n })),
    ltv: Number(bp(b.ltvPct, "ltvPct", { max: 9000n })),
    interest: Number(bp(b.interestPctMonth, "interestPctMonth", { max: 500n })),
  };
  const [s] = await c.get("sql")`
    update shops set melt_loss_mg_per_g = ${t.melt}, refining_bp = ${t.refining}, margin_bp = ${t.margin},
      making_bp = ${t.making}, ltv_bp = ${t.ltv}, interest_bp_month = ${t.interest}
    where id = ${c.get("shop").id} returning *`;
  return c.json(view(s as Shop));
});

settings.put("/profile", async c => {
  const b = await c.req.json().catch(() => ({}));
  const name = text(b.name, 80), city = text(b.city, 60);
  if (!name) throw new HttpError(400, "shop name is required", "name");
  const [s] = await c.get("sql")`update shops set name = ${name}, city = ${city || c.get("shop").city}, bis_reg = ${text(b.bisReg, 40) || null} where id = ${c.get("shop").id} returning *`;
  return c.json(view(s as Shop));
});
