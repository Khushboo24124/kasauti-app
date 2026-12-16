// The shop's own numbers: today's rates and the deductions/loan terms that appear as lines on every report.
import { Hono } from "hono";
import type { AppEnv, Shop } from "../env";
import { HttpError, text } from "../lib/http";
import { bp, paise, fmtBp, fmtPaise, parseDec } from "../domain/units";
import { GRADES, KARATS, tableFrom24, type KaratRates } from "../domain/gold";
import { marketRates } from "../services/market";

/** The shop's karat table; a shop that only set 24K rates gets them scaled as a starting point. */
export const karatTable = (s: Shop): KaratRates | null => s.karat_rates ?? (s.buy_rate24_paise != null && s.sell_rate24_paise != null ? tableFrom24(BigInt(s.buy_rate24_paise), BigInt(s.sell_rate24_paise)) : null);

export const settings = new Hono<AppEnv>();

const view = (s: Shop) => ({
  qrCode: (s as any).qr_code,
  shop: { name: s.name, ownerName: s.owner_name, phone: s.phone, city: s.city, gstin: s.gstin, bisReg: s.bis_reg, isDemo: s.is_demo },
  rates: {
    sell24: s.sell_rate24_paise != null ? fmtPaise(s.sell_rate24_paise) : null, buy24: s.buy_rate24_paise != null ? fmtPaise(s.buy_rate24_paise) : null, setAt: s.rate_set_at,
    karats: KARATS.map(k => { const t = karatTable(s)?.[k]; return { bp: k, karat: GRADES[k], buy: t ? fmtPaise(BigInt(t.buy)) : null, sell: t ? fmtPaise(BigInt(t.sell)) : null }; }),
    perKaratSet: !!s.karat_rates,
  },
  terms: {
    meltLossMgPerG: s.melt_loss_mg_per_g, refiningPct: fmtBp(BigInt(s.refining_bp)), marginPct: fmtBp(BigInt(s.margin_bp)),
    makingPct: fmtBp(BigInt(s.making_bp)), ltvPct: fmtBp(BigInt(s.ltv_bp)), interestPctMonth: fmtBp(BigInt(s.interest_bp_month)),
  },
});

// with today's IBJA rates, so the jeweller sees how far their own rates are from the market
const full = async (sql: any, s: Shop) => ({ ...view(s), market: await marketRates(sql).catch(() => null) });
settings.get("/", async c => c.json(await full(c.get("sql"), c.get("shop"))));

// A buying and a selling rate for every karat, per gram.
settings.put("/rates", async c => {
  const b = await c.req.json().catch(() => ({}));
  const table: KaratRates = {};
  for (const k of KARATS) {
    const r = b.karats?.[k] ?? {};
    const sell = paise(r.sell, `sell${k}`, { min: 100000n, max: 10_000_000n });
    const buy = paise(r.buy, `buy${k}`, { min: 100000n, max: 10_000_000n });
    if (buy > sell) throw new HttpError(400, `${GRADES[k]}: buying rate cannot be above the selling rate`, `buy${k}`);
    table[k] = { buy: buy.toString(), sell: sell.toString() };
  }
  for (let i = 1; i < KARATS.length; i++) {
    if (BigInt(table[KARATS[i]].sell) > BigInt(table[KARATS[i - 1]].sell)) throw new HttpError(400, `${GRADES[KARATS[i]]} cannot cost more than ${GRADES[KARATS[i - 1]]}`, `sell${KARATS[i]}`);
  }
  const [s] = await c.get("sql")`update shops set karat_rates = ${c.get("sql").json(table)}, sell_rate24_paise = ${table["9990"].sell}, buy_rate24_paise = ${table["9990"].buy}, rate_set_at = now()
    where id = ${c.get("shop").id} returning *`;
  return c.json(await full(c.get("sql"), s as Shop));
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
  return c.json(await full(c.get("sql"), s as Shop));
});

settings.put("/profile", async c => {
  const b = await c.req.json().catch(() => ({}));
  const name = text(b.name, 80), city = text(b.city, 60);
  if (!name) throw new HttpError(400, "shop name is required", "name");
  const [s] = await c.get("sql")`update shops set name = ${name}, city = ${city || c.get("shop").city}, bis_reg = ${text(b.bisReg, 40) || null} where id = ${c.get("shop").id} returning *`;
  return c.json(await full(c.get("sql"), s as Shop));
});
