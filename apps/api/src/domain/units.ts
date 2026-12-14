// Exact units. Money in paise, weight in milligrams, purity and percentages in basis points (9160 = 91.60%).
// All arithmetic is BigInt; rounding is half-up, once per line.

export class InputError extends Error {
  constructor(public field: string, message: string) { super(message); }
}

/** Parse a decimal string ("12.345", "₹1,250.50", "91.6%") into a scaled BigInt. */
export function parseDec(raw: unknown, scale: number, field: string, opts: { min?: bigint; max?: bigint; allowEmpty?: boolean } = {}): bigint {
  const s = String(raw ?? "").trim().replace(/,/g, "").replace(/^₹/, "").replace(/%$/, "");
  if (s === "") {
    if (opts.allowEmpty) return 0n;
    throw new InputError(field, "required");
  }
  const m = /^(\d{1,12})(?:\.(\d+))?$/.exec(s);
  if (!m) throw new InputError(field, "not a valid number");
  const frac = m[2] ?? "";
  if (frac.length > scale) throw new InputError(field, `at most ${scale} decimal places`);
  const v = BigInt(m[1] + frac.padEnd(scale, "0"));
  if (opts.min !== undefined && v < opts.min) throw new InputError(field, "too small");
  if (opts.max !== undefined && v > opts.max) throw new InputError(field, "too large");
  return v;
}

export const paise = (raw: unknown, field: string, opts?: { min?: bigint; max?: bigint; allowEmpty?: boolean }) => parseDec(raw, 2, field, opts);
export const mg = (gramsRaw: unknown, field: string) => parseDec(gramsRaw, 3, field, { min: 1n, max: 5_000_000n });
export const bp = (pctRaw: unknown, field: string, opts?: { min?: bigint; max?: bigint }) => parseDec(pctRaw, 2, field, opts);

/** Half-up division (symmetric for negatives). */
export function divRound(n: bigint, d: bigint): bigint {
  if (d < 0n) { n = -n; d = -d; }
  if (n >= 0n) return (n * 2n + d) / (2n * d);
  return -((-n * 2n + d) / (2n * d));
}

const fixed = (v: bigint, places: bigint, width: number) => {
  const neg = v < 0n, a = neg ? -v : v;
  return (neg ? "-" : "") + (a / places).toString() + "." + (a % places).toString().padStart(width, "0");
};
export const fmtPaise = (p: bigint) => fixed(p, 100n, 2);
export const fmtMg = (m: bigint) => fixed(m, 1000n, 3);
export const fmtBp = (b: bigint) => fixed(b, 100n, 2);
export const abs = (x: bigint) => (x < 0n ? -x : x);
