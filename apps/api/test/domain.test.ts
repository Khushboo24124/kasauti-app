import { describe, it, expect } from "vitest";
import { parseDec, divRound, fmtPaise, InputError } from "../src/domain/units";
import { karatToBp, rateFor, goldValue, normHuid, HUID_RE } from "../src/domain/gold";
import { oldGold, newItem, exchangeBalance } from "../src/domain/exchange";
import { pledge, interestBetween, outstanding } from "../src/domain/loan";
import { measure } from "../src/domain/measure";
import { ageOn, isAdult } from "../src/domain/people";

const D = (iso: string) => Date.parse(iso);

describe("units", () => {
  it("parses exactly and rejects bad input", () => {
    expect(parseDec("₹1,250.5", 2, "x")).toBe(125050n);
    expect(parseDec("91.6%", 2, "x")).toBe(9160n);
    expect(() => parseDec("1.2345", 3, "w")).toThrow(InputError);
    expect(() => parseDec("abc", 2, "x")).toThrow(InputError);
  });
  it("rounds half-up once", () => { expect(divRound(5n, 2n)).toBe(3n); expect(divRound(-5n, 2n)).toBe(-3n); });
});

describe("gold", () => {
  it("karat text to fineness", () => {
    expect(karatToBp("22K")).toBe(9160n); expect(karatToBp("24 k")).toBe(9990n); expect(karatToBp("18KT")).toBe(7500n); expect(karatToBp("gold")).toBeNull();
  });
  it("rate per purity is rounded first so the shown step multiplies exactly", () => {
    expect(rateFor(1322500n, 8340n)).toBe(1102965n);
    expect(goldValue(10040n, 8340n, 1322500n)).toBe(11073769n);
  });
  it("HUID format", () => { expect(HUID_RE.test(normHuid(" 3718g7 "))).toBe(true); });
});

describe("old gold exchange", () => {
  const og = oldGold({ netMg: 10000n, purityBp: 9160n, rate24: 1000000n, meltLossMgPerG: 15n, refiningBp: 100n, marginBp: 300n });
  it("itemised lines add up to the payout, paisa for paisa", () => {
    expect(og.gold).toBe(9160000n);
    expect(og.lines.reduce((a, l) => a + l.paise, 0n)).toBe(og.payout);
    expect(og.lines[1].paise).toBe(-137400n); // 150 mg at ₹9,160/g
  });
  it("new item: gold + making + 3% GST", () => {
    const n = newItem({ netMg: 2000n, purityBp: 9160n, makingBp: 1500n, rate24: 1000000n });
    expect([n.gold, n.making, n.gst, n.total].map(fmtPaise)).toEqual(["18320.00", "2748.00", "632.04", "21700.04"]);
  });
  it("balance sign says who pays", () => {
    expect(exchangeBalance(2170004n, og.payout) < 0n).toBe(true); // old gold worth more: shop pays
  });
});

describe("gold loan", () => {
  it("loan is capped at LTV of gold value", () => {
    const p = pledge({ goldValue: 10000000n, ltvBp: 7500n, interestBpMonth: 150n, termMonths: 6 });
    expect(fmtPaise(p.principal)).toBe("75000.00"); expect(fmtPaise(p.perMonth)).toBe("1125.00"); expect(fmtPaise(p.dueAtTerm)).toBe("81750.00");
    expect(pledge({ goldValue: 10000000n, ltvBp: 7500n, interestBpMonth: 150n, termMonths: 6, requested: 5000000n }).principal).toBe(5000000n);
    expect(pledge({ goldValue: 10000000n, ltvBp: 7500n, interestBpMonth: 150n, termMonths: 6, requested: 9000000n }).principal).toBe(7500000n);
  });
  it("interest: per day at monthly rate × 12 / 365, minimum one month", () => {
    expect(interestBetween(7500000n, 150n, D("2026-01-01"), D("2026-01-05"))).toBe(interestBetween(7500000n, 150n, 0, 30 * 864e5));
    expect(fmtPaise(interestBetween(7500000n, 150n, D("2026-01-01"), D("2027-01-01")))).toBe("13500.00"); // 18% a year
  });
  it("payments clear interest first; part-paid interest is not charged twice", () => {
    const l = { principal: 7500000n, interestBpMonth: 150n, startedAt: D("2026-01-01") };
    const once = outstanding(l, [{ at: D("2026-03-02"), paise: 100000n }], D("2026-03-02"));
    const none = outstanding(l, [], D("2026-03-02"));
    expect(once.total).toBe(none.total - 100000n);
    const big = outstanding(l, [{ at: D("2026-03-02"), paise: 9000000n }], D("2026-06-01"));
    expect(big.principal).toBe(0n); expect(big.interestDue).toBe(0n);
  });
});

describe("size from the QR ruler", () => {
  const qr = { tl: { x: 0, y: 0 }, tr: { x: 300, y: 0 }, br: { x: 300, y: 300 }, bl: { x: 0, y: 300 } };
  it("measures in mm", () => { expect(measure(qr, 30, { length: [{ x: 0, y: 0 }, { x: 220, y: 0 }] }).mm.length).toBe(22); });
  it("rejects a tilted or tiny QR", () => {
    expect(() => measure({ ...qr, tr: { x: 400, y: 0 } }, 30, {})).toThrow(/angle/);
    expect(() => measure({ tl: { x: 0, y: 0 }, tr: { x: 20, y: 0 }, br: { x: 20, y: 20 }, bl: { x: 0, y: 20 } }, 30, {})).toThrow(/small/);
  });
});

describe("age gate", () => {
  it("18th birthday counts", () => { expect(ageOn("2008-12-15", "2026-12-14")).toBe(17); expect(isAdult("2008-12-14", "2026-12-14")).toBe(true); });
});
