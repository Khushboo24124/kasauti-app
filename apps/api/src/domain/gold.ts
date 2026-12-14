// Gold facts used across the app.
import { abs, divRound } from "./units";

/** BIS hallmark grades (fineness in basis points) and their karat names. */
export const GRADES: Record<string, string> = { "9990": "24K", "9950": "24K", "9580": "23K", "9160": "22K", "8330": "20K", "7500": "18K", "5850": "14K" };
export const isGrade = (b: bigint) => b.toString() in GRADES;

export const HUID_RE = /^[A-Z0-9]{6}$/;
export const normHuid = (s: unknown) => String(s ?? "").trim().toUpperCase().replace(/\s+/g, "");

export const GST_BP = 300n; // 3% on gold jewellery

/** Rate per gram at a purity, rounded to the paisa first so every shown step multiplies exactly. */
export const rateFor = (rate24: bigint, purityBp: bigint) => divRound(rate24 * purityBp, 10000n);

/** Value of a weight at a purity: net mg × rate for that purity. */
export const goldValue = (netMg: bigint, purityBp: bigint, rate24: bigint) => divRound(netMg * rateFor(rate24, purityBp), 1000n);

/** "22K" from a bill or stamp → basis points (22K → 9160 as hallmarked, otherwise karat/24). */
export function karatToBp(text: unknown): bigint | null {
  const m = String(text ?? "").toUpperCase().match(/(\d{1,2})\s*K/);
  if (!m) return null;
  const k = Number(m[1]);
  if (k < 9 || k > 24) return null;
  const named: Record<number, bigint> = { 24: 9990n, 23: 9580n, 22: 9160n, 20: 8330n, 18: 7500n, 14: 5850n };
  return named[k] ?? BigInt(Math.round((k / 24) * 10000));
}

// ---------- a rate for every karat ----------
/** The karats the shop sets a buying and selling rate for (purity in basis points). */
export const KARATS = ["9990", "9160", "8330", "7500", "5850"] as const;
export type KaratRates = Record<string, { buy: string; sell: string }>;

/**
 * Rate per gram for any purity from the shop's karat table.
 * A standard karat uses its own rate. Any other purity (e.g. a lab result of 74.62%) uses the nearest karat's rate,
 * scaled by purity: rate(k) x purity / purity(k). The basis is shown on the report.
 */
export function rateAt(table: KaratRates, side: "buy" | "sell", purityBp: bigint): { rate: bigint; basis: string } {
  const exact = table[purityBp.toString()];
  if (exact) return { rate: BigInt(exact[side]), basis: `${GRADES[purityBp.toString()]} ${side === "buy" ? "buying" : "selling"} rate` };
  let best = KARATS[0] as string;
  for (const k of KARATS) if (table[k] && abs(BigInt(k) - purityBp) < abs(BigInt(best) - purityBp)) best = k;
  const rate = divRound(BigInt(table[best][side]) * purityBp, BigInt(best));
  return { rate, basis: `${GRADES[best]} ${side === "buy" ? "buying" : "selling"} rate scaled to this purity` };
}

/** Fill a karat table from 24K rates (used once, as a starting point the jeweller then edits). */
export const tableFrom24 = (buy24: bigint, sell24: bigint): KaratRates =>
  Object.fromEntries(KARATS.map(k => [k, { buy: rateFor(buy24, BigInt(k)).toString(), sell: rateFor(sell24, BigInt(k)).toString() }]));
