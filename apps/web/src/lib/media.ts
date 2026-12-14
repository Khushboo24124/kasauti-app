// Photos, videos and voice notes from the phone camera / mic, turned into data URLs for upload.
import QRCode from "qrcode";

export function fileToDataUrl(f: File | Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
}

/** Shrink a photo before upload (long side `max` px, JPEG). Keeps text on displays and reports readable. */
export async function compress(f: File | Blob, max = 1600): Promise<string> {
  const url = await fileToDataUrl(f);
  if (!url.startsWith("data:image/")) return url;
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

/** Demo shop only: a placeholder "photo" that says plainly it is SIMULATED. */
export function demoImage(label: string): string {
  const c = document.createElement("canvas"); c.width = 640; c.height = 400; const x = c.getContext("2d")!;
  x.fillStyle = "#F6E8C6"; x.fillRect(0, 0, 640, 400);
  x.strokeStyle = "#C98A00"; x.setLineDash([12, 8]); x.lineWidth = 4; x.strokeRect(12, 12, 616, 376);
  x.fillStyle = "#5B1A1A"; x.font = "bold 34px sans-serif"; x.fillText("SIMULATED", 36, 80);
  x.font = "22px sans-serif"; x.fillText("Demo placeholder, not a real photo", 36, 124); x.fillText(label, 36, 168);
  return c.toDataURL("image/jpeg", 0.8);
}
export const demoClip = (mime: string) => `data:${mime};base64,${btoa("SIMULATED demo clip")}`;

/** Demo shop only: draws a printed scale sheet with a real QR issued to the demo shop, plus a ring, as a "photo". */
export async function demoScalePhoto(qr: string, qrMm: number, view: "top" | "side"): Promise<string> {
  const px = 12;
  const c = document.createElement("canvas"); c.width = 110 * px; c.height = 70 * px; const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  const q = document.createElement("canvas"); await QRCode.toCanvas(q, qr, { margin: 0, width: qrMm * px });
  x.drawImage(q, 6 * px, 6 * px, qrMm * px, qrMm * px);
  x.strokeStyle = "#000"; x.lineWidth = 1;
  for (let mm = 0; mm <= 100; mm++) { x.beginPath(); x.moveTo((5 + mm) * px, 66 * px); x.lineTo((5 + mm) * px, (66 - (mm % 10 ? 2 : 4)) * px); x.stroke(); }
  x.fillStyle = "#C9A227";
  if (view === "top") { x.strokeStyle = "#C9A227"; x.lineWidth = 2.2 * px; x.beginPath(); x.ellipse(70 * px, 28 * px, 10 * px, 10 * px, 0, 0, Math.PI * 2); x.stroke(); }
  else x.fillRect(59 * px, 20 * px, 22 * px, 2.5 * px);
  x.fillStyle = "#8A0000"; x.font = `bold ${3 * px}px sans-serif`; x.fillText(`SIMULATED demo photo (${view === "top" ? "from above" : "from the side"})`, 40 * px, 52 * px);
  return c.toDataURL("image/jpeg", 0.92);
}
