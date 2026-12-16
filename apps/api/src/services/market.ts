// Today's market rate: the IBJA (India Bullion and Jewellers Association) benchmark, read from a public page
// (MeltValue publishes the IBJA AM and PM rates as plain text). Read at most every 6 hours; the last good
// reading is kept with its date. If the page cannot be read or looks wrong, nothing is guessed.
import type { Sql } from "../db/client";

export const MARKET_URL = "https://meltvalue.com/in/ibja-rates.md";
export const MARKET_SOURCE = "IBJA benchmark, via MeltValue.com";
const ROWS: [RegExp, string][] = [[/^24K\s*\(999\)/i, "9990"], [/^22K\s*\(916\)/i, "9160"], [/^18K\s*\(750\)/i, "7500"], [/^14K\s*\(585\)/i, "5850"]];

/** Rates per gram in paise for 24K, 22K, 18K, 14K, and the date line, or null if the text is not as expected. */
export function parseIbja(md: string): { karats: Record<string, string>; label: string } | null {
  const karats: Record<string, string> = {};
  for (const line of md.split("\n")) {
    const cells = line.split("|").map(c => c.trim()).filter(Boolean);
    if (cells.length < 2) continue;
    const row = ROWS.find(([re]) => re.test(cells[0])); if (!row) continue;
    const amounts = cells[1].match(/[\d,]+/g)?.map(a => a.replace(/,/g, "")).filter(a => /^\d{4,7}$/.test(a));
    if (!amounts?.length || karats[row[1]]) continue;
    karats[row[1]] = String(BigInt(amounts[amounts.length - 1]) * 10n);   // latest (PM if given) per 10 g -> paise per gram
  }
  const r = (k: string) => Number(karats[k] ?? 0) / 100;
  if (!(r("9990") >= 3000 && r("9990") <= 50000)) return null;                      // a believable rupees-per-gram for 24K
  if (!(r("9160") > 0 && r("9160") < r("9990") && r("9160") / r("9990") > 0.86 && r("9160") / r("9990") < 0.96)) return null;
  if (karats["7500"] && !(r("7500") < r("9160"))) return null;
  if (karats["5850"] && !(r("5850") < (r("7500") || r("9160")))) return null;
  const when = /Latest rate:\s*([^\n·|]+?)(?:\s*$|\n)/im.exec(md)?.[1]?.trim()
    ?? /IBJA gold rate,\s*([0-9]{1,2}\s+\w+\s+20\d\d)/i.exec(md)?.[1] ?? "date not given";
  return { karats, label: when.replace(/\s+/g, " ").slice(0, 60) };
}

export type Market = { rates: Record<string, string>; label: string; source: string; readAt: string; stale: boolean } | null;
const view = (row: any, stale: boolean): Market => ({ rates: row.karats, label: row.rate_label, source: row.source, readAt: new Date(row.fetched_at).toISOString(), stale });

export async function marketRates(sql: Sql): Promise<Market> {
  const [last] = await sql`select fetched_at, karats, rate_label, source from ref_rates where karats is not null order by fetched_at desc limit 1`;
  if (last && Date.now() - new Date(last.fetched_at).getTime() < 6 * 3600_000) return view(last, false);
  try {
    const r = await fetch(MARKET_URL, { signal: AbortSignal.timeout(6000), headers: { accept: "text/markdown, text/plain" } });
    const got = r.ok ? parseIbja(await r.text()) : null;
    if (!got) return last ? view(last, true) : null;
    const [row] = await sql`insert into ref_rates (rate24_paise, karats, rate_label, source)
      values (${got.karats["9990"]}, ${sql.json(got.karats)}, ${got.label}, ${MARKET_SOURCE}) returning fetched_at, karats, rate_label, source`;
    return view(row, false);
  } catch { return last ? view(last, true) : null; }
}
