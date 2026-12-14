// The Kasauti A4 mat: layout (mm), drawing it as SVG for printing, and finding its 4 corner QRs in a photo.
import QRCode from "qrcode";
import jsQR from "jsqr";

export const MAT = { w: 210, h: 297, qrMm: 22, centres: { 1: [25, 25], 2: [185, 25], 3: [185, 272], 4: [25, 272] } as Record<number, [number, number]> };
export type P = { x: number; y: number };
export type FoundQr = { text: string; corners: P[] };

/** One QR as SVG rects in mm, exactly MAT.qrMm wide (no quiet zone: the sheet around it is white). */
export function qrRects(text: string, cx: number, cy: number): string {
  const q = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = q.modules.size, m = MAT.qrMm / n, x0 = cx - MAT.qrMm / 2, y0 = cy - MAT.qrMm / 2;
  let out = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.modules.get(r, c)) out += `<rect x="${(x0 + c * m).toFixed(3)}" y="${(y0 + r * m).toFixed(3)}" width="${(m + 0.01).toFixed(3)}" height="${(m + 0.01).toFixed(3)}"/>`;
  return out;
}

/** Full sheet as an SVG string in millimetres: 4 signed corner QRs, an L-shaped ruler (bottom and left), a 10 cm test line. */
export function matSvg(m: { id: string; qrs: Record<string, string>; shopName: string; expiresAt: string }): string {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAT.w} ${MAT.h}" width="${MAT.w}mm" height="${MAT.h}mm" font-family="sans-serif"><rect width="${MAT.w}" height="${MAT.h}" fill="#fff"/><g fill="#000">`;
  for (const k of [1, 2, 3, 4]) s += qrRects(m.qrs[k], ...MAT.centres[k]);
  s += `</g>`;
  // bottom ruler: x 40..170 mm at y 283, ticks upward; labels in cm
  for (let i = 0; i <= 130; i++) { const x = 40 + i, h = i % 10 === 0 ? 5 : i % 5 === 0 ? 3.5 : 2; s += `<line x1="${x}" y1="283" x2="${x}" y2="${283 - h}" stroke="#000" stroke-width="0.2"/>`; if (i % 10 === 0) s += `<text x="${x}" y="287.5" font-size="3" text-anchor="middle">${i / 10}</text>`; }
  s += `<line x1="40" y1="283" x2="170" y2="283" stroke="#000" stroke-width="0.3"/>`;
  // 10 cm test line, drawn bold above the ruler
  s += `<line x1="40" y1="${276}" x2="140" y2="276" stroke="#000" stroke-width="0.8"/><line x1="40" y1="273.5" x2="40" y2="278.5" stroke="#000" stroke-width="0.4"/><line x1="140" y1="273.5" x2="140" y2="278.5" stroke="#000" stroke-width="0.4"/>`;
  s += `<text x="90" y="273" font-size="3" text-anchor="middle">10 cm test line: measure it with a ruler after printing</text>`;
  // left ruler: y 45..245 mm at x 12, ticks to the right
  for (let i = 0; i <= 200; i++) { const y = 45 + i, h = i % 10 === 0 ? 5 : i % 5 === 0 ? 3.5 : 2; s += `<line x1="12" y1="${y}" x2="${12 + h}" y2="${y}" stroke="#000" stroke-width="0.2"/>`; if (i % 10 === 0) s += `<text x="19" y="${y + 1}" font-size="3">${i / 10}</text>`; }
  s += `<line x1="12" y1="45" x2="12" y2="245" stroke="#000" stroke-width="0.3"/>`;
  // area for the jewellery
  s += `<rect x="30" y="45" width="165" height="215" fill="none" stroke="#999" stroke-width="0.3" stroke-dasharray="2 1.5"/>`;
  s += `<text x="112.5" y="152" font-size="4" text-anchor="middle" fill="#bbb">Place the jewellery inside this box</text>`;
  // header between the top QRs
  const esc = (t: string) => t.replace(/[<&>]/g, c => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;" }[c]!));
  s += `<text x="105" y="19" font-size="5" font-weight="bold" text-anchor="middle">Kasauti measuring mat</text>`;
  s += `<text x="105" y="25" font-size="3.2" text-anchor="middle">${esc(m.shopName)} · mat ${m.id} · valid until ${new Date(m.expiresAt).toLocaleDateString("en-IN")}</text>`;
  s += `<text x="105" y="30" font-size="3" text-anchor="middle">Print on A4 at 100% (Actual size). Keep all 4 corner QRs in every photo.</text>`;
  s += `<text x="105" y="34.5" font-size="3" text-anchor="middle">Lay the piece flat inside the box; shoot from above.</text>`;
  return s + `</svg>`;
}

/** Find the mat's corner QRs in a photo: each quarter of the photo is searched on its own, so all 4 are found. */
export function findMatQrs(img: HTMLImageElement | HTMLCanvasElement): FoundQr[] {
  const W = (img as any).naturalWidth ?? img.width, H = (img as any).naturalHeight ?? img.height;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img as any, 0, 0, W, H);
  const out: FoundQr[] = [];
  const cw = Math.round(W * 0.6), ch = Math.round(H * 0.6);
  for (const [ox, oy] of [[0, 0], [W - cw, 0], [W - cw, H - ch], [0, H - ch]]) {
    const d = x.getImageData(ox, oy, cw, ch);
    const code = jsQR(d.data, cw, ch, { inversionAttempts: "dontInvert" });
    if (!code || !/^KSC/.test(code.data) || out.some(f => f.text === code.data)) continue;
    const L = code.location;
    out.push({ text: code.data, corners: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map(p => ({ x: p.x + ox, y: p.y + oy })) });
  }
  return out;
}
