// Old gold value with every deduction on its own line, the new item's price, and the balance.
import { divRound, fmtBp, fmtMg, fmtPaise } from "./units";
import { GST_BP } from "./gold";

export type Line = { key: string; label: string; paise: bigint };

/** rate: rupees (paise) per gram at this purity, from the shop's karat table (rateAt). */
export interface OldGoldIn { netMg: bigint; purityBp: bigint; rate: bigint; basis?: string; meltLossMgPerG: bigint; refiningBp: bigint; marginBp: bigint }

export function oldGold(o: OldGoldIn) {
  const ratePurity = o.rate;
  const gold = divRound(o.netMg * ratePurity, 1000n);
  const lossMg = divRound(o.netMg * o.meltLossMgPerG, 1000n);
  const meltLoss = divRound(lossMg * ratePurity, 1000n);
  const afterMelt = gold - meltLoss;
  const refining = divRound(afterMelt * o.refiningBp, 10000n);
  const margin = divRound(afterMelt * o.marginBp, 10000n);
  const payout = afterMelt - refining - margin;
  const lines: Line[] = [
    { key: "gold", label: `${fmtMg(o.netMg)} g at ${fmtBp(o.purityBp)}%, ₹${fmtPaise(ratePurity)}/g${o.basis ? ` (${o.basis})` : ""}`, paise: gold },
    { key: "melt", label: `Melting loss ${fmtMg(lossMg)} g (${o.meltLossMgPerG} mg per gram)`, paise: -meltLoss },
    { key: "refining", label: `Refining ${fmtBp(o.refiningBp)}%`, paise: -refining },
    { key: "margin", label: `Shop margin ${fmtBp(o.marginBp)}%`, paise: -margin },
  ];
  return { ratePurity, gold, lossMg, payout, lines, payoutOfGoldBp: gold > 0n ? divRound(payout * 10000n, gold) : 0n };
}

/** rate: selling rate per gram for the new item's karat. */
export interface NewItemIn { netMg: bigint; makingBp: bigint; rate: bigint }

export function newItem(n: NewItemIn) {
  const gold = divRound(n.netMg * n.rate, 1000n);
  const making = divRound(gold * n.makingBp, 10000n);
  const gst = divRound((gold + making) * GST_BP, 10000n);
  return { gold, making, gst, total: gold + making + gst };
}

/** Positive: customer pays the shop. Negative: shop pays the customer. */
export const exchangeBalance = (newTotal: bigint, oldPayout: bigint) => newTotal - oldPayout;
