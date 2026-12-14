// Size from a photo: the Kasauti QR, printed at a known side length, is the ruler.
export type Pt = { x: number; y: number };
export type Corners = { tl: Pt; tr: Pt; br: Pt; bl: Pt };
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const ok = (p: Pt) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

export function measure(qr: Corners, qrMm: number, pairs: Record<string, [Pt, Pt]>) {
  if (![qr.tl, qr.tr, qr.br, qr.bl].every(ok)) throw new Error("QR corners missing");
  const sides = [dist(qr.tl, qr.tr), dist(qr.tr, qr.br), dist(qr.br, qr.bl), dist(qr.bl, qr.tl)];
  const side = sides.reduce((a, b) => a + b, 0) / 4;
  if (side < 40) throw new Error("the QR is too small in the photo; move the camera closer");
  // a QR seen at a steep angle is not square: the ruler would be wrong
  if (Math.max(...sides) / Math.min(...sides) > 1.15) throw new Error("photo taken at an angle; shoot from straight above");
  const pxPerMm = side / qrMm;
  const mm: Record<string, number> = {};
  for (const [k, [a, b]] of Object.entries(pairs)) {
    if (!ok(a) || !ok(b)) throw new Error(`mark both ends for ${k}`);
    mm[k] = Math.round((dist(a, b) / pxPerMm) * 10) / 10;
  }
  return { pxPerMm: Math.round(pxPerMm * 100) / 100, mm };
}
