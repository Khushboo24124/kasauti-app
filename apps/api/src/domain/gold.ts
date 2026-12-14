// Gold facts used across the app.
import { divRound } from "./units";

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
