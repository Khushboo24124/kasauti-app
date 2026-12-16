import { describe, expect, it } from "vitest";
import { parseIbja } from "../src/services/market";

// the page's format (MeltValue IBJA rates, 7 Dec 2026)
const PAGE = `# IBJA Gold Rate Today

By MeltValue.com · India Bullion and Jewellers Association benchmark · Latest rate: 7 December 2026, closing (PM)

IBJA gold rate, 7 December 2026

| Per 10 grams | AM · PM               |
| ------------ | --------------------- |
| 24K (999)    | ₹1,28,585 · ₹1,28,945 |
| 995 gold     | ₹1,28,070 · ₹1,28,429 |
| 22K (916)    | ₹1,17,784 · ₹1,18,114 |
| 18K (750)    | ₹96,439 · ₹96,709     |
| 14K (585)    | ₹75,222 · ₹75,433     |
`;

describe("IBJA page reader", () => {
  it("reads the closing (PM) rate per gram for each karat, exactly", () => {
    const r = parseIbja(PAGE)!;
    expect(r.karats).toEqual({ "9990": "1289450", "9160": "1181140", "7500": "967090", "5850": "754330" });  // paise per gram
    expect(r.label).toBe("7 December 2026, closing (PM)");
  });
  it("uses the morning rate when only that is out", () => {
    const am = PAGE.replace("₹1,28,585 · ₹1,28,945", "₹1,28,585").replace("₹1,17,784 · ₹1,18,114", "₹1,17,784");
    expect(parseIbja(am)!.karats["9990"]).toBe("1285850");
  });
  it("refuses a page that changed or makes no sense", () => {
    expect(parseIbja("<html>Service unavailable</html>")).toBeNull();
    expect(parseIbja(PAGE.replace("₹1,17,784 · ₹1,18,114", "₹1,37,784 · ₹1,38,114"))).toBeNull();   // 22K dearer than 24K
    expect(parseIbja(PAGE.replace("₹1,28,585 · ₹1,28,945", "₹128 · ₹129"))).toBeNull();               // unbelievable 24K
  });
});
