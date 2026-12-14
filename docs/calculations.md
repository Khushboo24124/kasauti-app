# Calculation rules

All maths runs on the server with exact integers: money in paise, weight in milligrams, purity in basis points.
Rounding is half-up, once per line, so every line on a report multiplies exactly.

| What | Rule |
|---|---|
| Rate at a purity | the shop sets a buying and selling rate for every karat (24K, 22K, 20K, 18K, 14K); a standard karat uses its own rate; any other purity (e.g. a lab 74.62%) uses the nearest karat's rate × purity / that karat's purity, rounded to the paisa first |
| Several pieces | each piece is valued on its own line (its own weight, purity and rate); the totals are the sum |
| Old gold value | net weight × buying rate at the tested purity |
| Melting loss | (net weight × mg per gram) × rate at purity, shown as its own line |
| Refining, shop margin | % of value after melting loss, each its own line |
| New jewellery | net weight × selling rate of its karat, + making %, + 3% GST |
| Exchange balance | new jewellery total − old gold value after deductions (positive: customer pays) |
| Gold loan amount | up to gold value × loan-to-value %; the customer may take less |
| Loan interest | monthly rate × 12 / 365 per day; the first period is at least one month; payments clear interest first, then principal |
| Size | QR printed at a known side (30 mm) is the ruler; a tilted (non-square) or tiny QR is rejected |
| Age | under 18 cannot sell or pledge gold |
| Purity evidence | lab > machine > hallmark record > jeweller's own test > claim; "no test, no gold": a deal or loan cannot be finalised on a claim |
