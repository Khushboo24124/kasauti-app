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

let demoN = 0;
/** Demo shop only: a placeholder "photo" that says plainly it is SIMULATED (each one different, since the same photo cannot be uploaded twice). */
export function demoImage(label: string): string {
  const c = document.createElement("canvas"); c.width = 640; c.height = 400; const x = c.getContext("2d")!;
  x.fillStyle = "#F6E8C6"; x.fillRect(0, 0, 640, 400);
  x.strokeStyle = "#C98A00"; x.setLineDash([12, 8]); x.lineWidth = 4; x.strokeRect(12, 12, 616, 376);
  x.fillStyle = "#5B1A1A"; x.font = "bold 34px sans-serif"; x.fillText("SIMULATED", 36, 80);
  x.font = "22px sans-serif"; x.fillText("Demo placeholder, not a real photo", 36, 124); x.fillText(label, 36, 168);
  x.font = "14px sans-serif"; x.fillText(`${new Date().toLocaleString("en-IN")} #${++demoN}`, 36, 360);
  return c.toDataURL("image/jpeg", 0.8);
}
export const demoClip = (mime: string) => `data:${mime};base64,${btoa(`SIMULATED demo clip ${Date.now()} ${++demoN}`)}`;

/** Demo shop only: the printed A4 mat with a piece on it, drawn as a "photo" (6 px per mm), labelled SIMULATED. */
export async function demoMatPhoto(mat: { qrs: Record<string, string>; id: string; shopName: string; expiresAt: string }, view: "lw" | "height" | "view"): Promise<string> {
  const { matSvg } = await import("./mat");
  const px = 6, c = document.createElement("canvas"); c.width = 210 * px; c.height = 297 * px;
  const x = c.getContext("2d")!;
  const img = new Image();
  await new Promise<void>(r => { img.onload = () => r(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(matSvg(mat)); });
  x.drawImage(img, 0, 0, c.width, c.height);
  x.strokeStyle = "#C9A227"; x.fillStyle = "#C9A227";
  if (view === "height") x.fillRect(80 * px, 120 * px, 50 * px, 3 * px);          // piece on its side: 50 x 3 mm
  else { x.lineWidth = 3 * px; x.beginPath(); x.ellipse(105 * px, 150 * px, 30 * px, 30 * px, 0, 0, Math.PI * 2); x.stroke(); } // bangle 60 mm across
  x.fillStyle = "#8A0000"; x.font = `bold ${5 * px}px sans-serif`; x.fillText(`SIMULATED demo photo ${++demoN}`, 40 * px, 235 * px);
  return c.toDataURL("image/jpeg", 0.92);
}

/** Any recording (webm, ogg, mp4, m4a...) -> 16 kHz mono 16-bit WAV, which Gemini can always listen to.
 *  At most 60 seconds are kept. Falls back to the original if the browser cannot decode it. */
export async function toWav(blob: Blob): Promise<Blob> {
  try {
    const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx = new AC();
    const decoded: AudioBuffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    ctx.close?.();
    const rate = 16000, secs = Math.min(decoded.duration, 60);
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(secs * rate)), rate);
    const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); out.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true);
    out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, "data"); out.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) { const v = Math.max(-1, Math.min(1, pcm[i])); out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
    return new Blob([out.buffer], { type: "audio/wav" });
  } catch { return blob; }
}
