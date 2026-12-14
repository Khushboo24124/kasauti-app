// Size from a photo on the Kasauti A4 mat.
// The mat has a signed QR in each corner at known printed positions (mm). The four QR centres give a homography
// (the same idea as forensic L-scales and marker boards): every tap is mapped to flat millimetres on the sheet,
// so a slightly tilted phone still measures correctly.
export type Pt = { x: number; y: number };
const ok = (p: Pt) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** A4 mat layout, in mm from the top-left of the sheet. */
export const MAT = {
  sheet: { w: 210, h: 297 },
  qrMm: 22,
  // centre of each corner QR: 1 top-left, 2 top-right, 3 bottom-right, 4 bottom-left
  centres: { 1: { x: 25, y: 25 }, 2: { x: 185, y: 25 }, 3: { x: 185, y: 272 }, 4: { x: 25, y: 272 } } as Record<number, Pt>,
};

/** Solve the 3x3 homography H (h33 = 1) that maps 4 source points to 4 destination points. */
export function homography(src: Pt[], dst: Pt[]): number[] {
  const A: number[][] = [], b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Gaussian elimination with partial pivoting
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) throw new Error("the corner QRs are in a line; photograph the whole mat");
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return [...b.map((v, i) => v / A[i][i]), 1];
}
export function apply(H: number[], p: Pt): Pt {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
}

export type FoundQr = { corner: number; corners: Pt[] };  // corners: the QR's 4 corners in the photo

/**
 * Map the photo onto the mat and measure each tapped pair in mm.
 * Checks: all 4 corner QRs found; each QR comes out about 22 mm square on the flattened sheet
 * (a sheet printed at mixed scale, like a QR printed larger than the layout, fails here).
 */
export function measureOnMat(found: FoundQr[], pairs: Record<string, [Pt, Pt]>) {
  const byCorner = new Map(found.map(f => [f.corner, f]));
  if (![1, 2, 3, 4].every(c => byCorner.has(c))) throw new Error("all 4 corner QRs must be in the photo; keep the piece inside the mat and the corners uncovered");
  const centre = (f: FoundQr) => { if (f.corners.length !== 4 || !f.corners.every(ok)) throw new Error("QR corners missing"); return { x: f.corners.reduce((a, p) => a + p.x, 0) / 4, y: f.corners.reduce((a, p) => a + p.y, 0) / 4 }; };
  const src = [1, 2, 3, 4].map(c => centre(byCorner.get(c)!));
  const H = homography(src, [1, 2, 3, 4].map(c => MAT.centres[c]));
  for (const c of [1, 2, 3, 4]) {
    const q = byCorner.get(c)!.corners.map(p => apply(H, p));
    const sides = q.map((p, i) => dist(p, q[(i + 1) % 4]));
    const side = sides.reduce((a, s) => a + s, 0) / 4;
    if (Math.abs(side - MAT.qrMm) > MAT.qrMm * 0.1) throw new Error(`the mat is not printed at its true size (corner QR measures ${side.toFixed(1)} mm, should be ${MAT.qrMm} mm): print it again at 100% / actual size`);
  }
  const px = dist(src[0], src[1]) / (MAT.centres[2].x - MAT.centres[1].x); // pixels per mm along the top edge, for the "too far" check
  if (px < 3) throw new Error("the mat is too small in the photo; move the camera closer");
  const mm: Record<string, number> = {};
  for (const [k, [a, b]] of Object.entries(pairs)) {
    if (!ok(a) || !ok(b)) throw new Error(`mark both ends for ${k}`);
    mm[k] = Math.round(dist(apply(H, a), apply(H, b)) * 10) / 10;
  }
  return { mm, pxPerMm: Math.round(px * 100) / 100 };
}
