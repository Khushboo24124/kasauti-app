import { describe, it, expect } from "vitest";
import { parseDec, divRound, fmtPaise, InputError } from "../src/domain/units";
import { karatToBp, rateFor, goldValue, normHuid, HUID_RE, rateAt, tableFrom24 } from "../src/domain/gold";
import { oldGold, newItem, exchangeBalance } from "../src/domain/exchange";
import { pledge, interestBetween, outstanding } from "../src/domain/loan";
import { measureOnMat, MAT, homography, apply } from "../src/domain/measure";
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
  const og = oldGold({ netMg: 10000n, purityBp: 9160n, rate: 916000n, meltLossMgPerG: 15n, refiningBp: 100n, marginBp: 300n });
  it("itemised lines add up to the payout, paisa for paisa", () => {
    expect(og.gold).toBe(9160000n);
    expect(og.lines.reduce((a, l) => a + l.paise, 0n)).toBe(og.payout);
    expect(og.lines[1].paise).toBe(-137400n); // 150 mg at ₹9,160/g
  });
  it("new item: gold + making + 3% GST", () => {
    const n = newItem({ netMg: 2000n, makingBp: 1500n, rate: 916000n });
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

describe("rate for every karat", () => {
  const t: Record<string, { buy: string; sell: string }> = { ...tableFrom24(1300000n, 1400000n), "9160": { buy: "1180000", sell: "1290000" } };
  it("a standard karat uses its own rate", () => { expect(rateAt(t, "buy", 9160n).rate).toBe(1180000n); });
  it("another purity scales the nearest karat's rate", () => {
    const r = rateAt(t, "buy", 7462n); // nearest is 18K (7500)
    expect(r.rate).toBe(divRound(BigInt(t["7500"].buy) * 7462n, 7500n)); expect(r.basis).toMatch(/18K/);
  });
});

describe("size on the A4 mat", () => {
  // a photo at 4 px per mm, shifted, no tilt: each corner QR is 22 mm = 88 px square around its centre
  const px = 4, off = { x: 30, y: 50 };
  const toPhoto = (p: { x: number; y: number }) => ({ x: off.x + p.x * px, y: off.y + p.y * px });
  const qrAt = (c: number, side = MAT.qrMm) => { const m = MAT.centres[c], h = side / 2; return { corner: c, corners: [[-h, -h], [h, -h], [h, h], [-h, h]].map(([dx, dy]) => toPhoto({ x: m.x + dx, y: m.y + dy })) }; };
  const all = [1, 2, 3, 4].map(c => qrAt(c));
  it("measures in mm", () => {
    const r = measureOnMat(all, { length: [toPhoto({ x: 60, y: 100 }), toPhoto({ x: 120, y: 100 })] });
    expect(r.mm.length).toBe(60);
  });
  it("corrects a tilted photo", () => {
    const H = homography([{ x: 0, y: 0 }, { x: 210, y: 0 }, { x: 210, y: 297 }, { x: 0, y: 297 }], [{ x: 100, y: 80 }, { x: 900, y: 120 }, { x: 980, y: 1300 }, { x: 40, y: 1250 }]);
    const tilt = (p: { x: number; y: number }) => apply(H, p);
    const found = [1, 2, 3, 4].map(c => { const m = MAT.centres[c], h = 11; return { corner: c, corners: [[-h, -h], [h, -h], [h, h], [-h, h]].map(([dx, dy]) => tilt({ x: m.x + dx, y: m.y + dy })) }; });
    expect(measureOnMat(found, { w: [tilt({ x: 50, y: 150 }), tilt({ x: 110, y: 150 })] }).mm.w).toBe(60);
  });
  it("rejects a missing corner and a wrongly printed mat", () => {
    expect(() => measureOnMat(all.slice(0, 3), {})).toThrow(/all 4/);
    expect(() => measureOnMat([qrAt(1, 70), qrAt(2, 70), qrAt(3, 70), qrAt(4, 70)], {})).toThrow(/true size/);
  });
});

describe("age gate", () => {
  it("18th birthday counts", () => { expect(ageOn("2008-12-15", "2026-12-14")).toBe(17); expect(isAdult("2008-12-14", "2026-12-14")).toBe(true); });
});
