// Gold loan (girvi): amount from gold value, simple monthly interest accrued per day, payments clear interest first.
import { divRound } from "./units";

export interface PledgeIn { goldValue: bigint; ltvBp: bigint; interestBpMonth: bigint; termMonths: number; requested?: bigint }

export function pledge(p: PledgeIn) {
  const max = divRound(p.goldValue * p.ltvBp, 10000n);
  const principal = p.requested && p.requested > 0n && p.requested < max ? p.requested : max;
  const perMonth = divRound(principal * p.interestBpMonth, 10000n);
  return { max, principal, perMonth, dueAtTerm: principal + perMonth * BigInt(p.termMonths) };
}

const DAY = 86_400_000;
/** Interest owed on `principal` between two instants: monthly rate × 12 / 365 per day.
 *  The first period of a loan is charged at least one month (30 days); later periods are charged by the day. */
export function interestBetween(principal: bigint, interestBpMonth: bigint, fromMs: number, toMs: number, minDays = 30) {
  const days = BigInt(Math.max(minDays, Math.ceil((toMs - fromMs) / DAY), 0));
  return divRound(principal * interestBpMonth * 12n * days, 10000n * 365n);
}

export type Payment = { at: number; paise: bigint };

/** Walk payments in order: each pays interest owed so far (carried + accrued) first, the rest reduces principal. */
export function outstanding(l: { principal: bigint; interestBpMonth: bigint; startedAt: number }, payments: Payment[], asOf: number) {
  let principal = l.principal, from = l.startedAt, carried = 0n, interestPaid = 0n, principalPaid = 0n;
  for (const p of [...payments].sort((a, b) => a.at - b.at)) {
    const minDays = from === l.startedAt ? 30 : 0;
    const owed = carried + (principal > 0n ? interestBetween(principal, l.interestBpMonth, from, p.at, minDays) : 0n);
    const toInterest = p.paise < owed ? p.paise : owed;
    let toPrincipal = p.paise - toInterest;
    if (toPrincipal > principal) toPrincipal = principal;
    carried = owed - toInterest;
    interestPaid += toInterest; principalPaid += toPrincipal;
    principal -= toPrincipal; from = p.at;
  }
  const interestDue = carried + (principal > 0n ? interestBetween(principal, l.interestBpMonth, from, asOf, from === l.startedAt ? 30 : 0) : 0n);
  return { principal, interestDue, total: principal + interestDue, interestPaid, principalPaid };
}
