// Size on the Kasauti QR scale. The QR is found in the photo first and checked by the server
// (issued to this shop, signed, unexpired, not withdrawn); only then are the taps turned into millimetres.
import { useState } from "react";
import jsQR from "jsqr";
import { Pick } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { demoScalePhoto } from "../../lib/media";

type P = { x: number; y: number };
const VIEWS = {
  top: { title: "From above: length and width", taps: ["length: one end", "length: other end", "width: one side", "width: other side"], keys: ["length", "width"] },
  side: { title: "From the side: height", taps: ["height: bottom", "height: top"], keys: ["height"] },
} as const;
const COLORS = ["#5B1A1A", "#C08A1E"];

export function ScaleStep({ deal, locked, onDone }: { deal: any; locked: boolean; onDone: (d: any) => void }) {
  const [view, setView] = useState<"top" | "side">(deal.data.size?.mm?.length ? "side" : "top");
  const [img, setImg] = useState<{ url: string; w: number; h: number } | null>(null);
  const [qr, setQr] = useState<{ text: string; corners: Record<string, P> } | null>(null);
  const [pts, setPts] = useState<P[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sim, setSim] = useState(false);
  const V = VIEWS[view];

  const load = async (url: string, simulated = false) => {
    setMsg(null); setPts([]); setQr(null); setSim(simulated);
    const im = await new Promise<HTMLImageElement>(r => { const i = new Image(); i.onload = () => r(i); i.src = url; });
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d")!; x.drawImage(im, 0, 0);
    const code = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    setImg({ url, w: im.width, h: im.height });
    if (!code) { setMsg("No QR found. Put the piece on the printed Kasauti scale with the whole QR in the photo."); return; }
    const L = code.location;
    setQr({ text: code.data, corners: { tl: L.topLeftCorner, tr: L.topRightCorner, br: L.bottomRightCorner, bl: L.bottomLeftCorner } });
  };
  const demo = async () => {
    const s = await shopApi<any>("/shop/scales", { body: {} });
    await load(await demoScalePhoto(s.qr, s.qrMm, view), true);
  };
  const submit = async () => {
    if (!img || !qr) return;
    setBusy(true); setMsg(null);
    const points: Record<string, P[]> = {};
    V.keys.forEach((k, i) => { points[k] = [pts[i * 2], pts[i * 2 + 1]]; });
    try {
      const d = await shopApi(`/shop/deals/${deal.id}/evidence`, { body: { kind: "scale", dataUrl: img.url, qr: qr.text, corners: qr.corners, points, measure: view, simulate: sim } });
      setImg(null); setQr(null); setPts([]);
      if (view === "top") setView("side");
      onDone(d);
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const mm = deal.data.size?.mm;
  return <div className="stack">
    <div className="small muted">Use your printed Kasauti scale (Settings, then QR measuring scale). Shoot straight on, whole QR in the photo. A copied, altered, expired or withdrawn QR is rejected, so the scale cannot be swapped.</div>
    {mm && <div className="small"><b>Measured:</b> {["length", "width", "height"].map(k => `${k} ${mm[k] ?? "?"} mm`).join(" · ")} <span className="tiny muted">(scale {deal.data.size.scaleId}, the {deal.data.size.qrMm} mm QR is the ruler)</span></div>}
    <div className="seg" style={{ gridTemplateColumns: "1fr 1fr" }}>
      {(["top", "side"] as const).map(v => <button key={v} className={view === v ? "on" : ""} onClick={() => { setView(v); setImg(null); setPts([]); }}>{VIEWS[v].title}</button>)}
    </div>
    <div className="row wrap" style={{ gap: 8 }}>
      <Pick label="Photo on the QR scale" disabled={locked} onData={u => load(u)} />
      {deal.isDemo && <button className="btn sm ghost" disabled={locked} onClick={demo}>Demo: SIMULATED scale photo</button>}
    </div>
    {msg && <div className="err">{msg}</div>}
    {img && qr && <div className="stack">
      <div className="small" style={{ color: "var(--fair)" }}>QR found and outlined in green. Now tap on the photo: <b>{V.taps[pts.length] ?? "all points marked"}</b> ({pts.length} of {V.taps.length})</div>
      <div style={{ position: "relative", display: "inline-block", alignSelf: "flex-start", maxWidth: "100%" }}>
        <img src={img.url} alt="piece on the scale" style={{ display: "block", maxWidth: "100%", maxHeight: "65vh", width: "auto", height: "auto", cursor: "crosshair", borderRadius: 10 }}
          onClick={e => { const r = (e.target as HTMLImageElement).getBoundingClientRect(); if (pts.length < V.taps.length) setPts([...pts, { x: (e.clientX - r.left) / r.width * img.w, y: (e.clientY - r.top) / r.height * img.h }]); }} />
        <svg viewBox={`0 0 ${img.w} ${img.h}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
          <polygon points={["tl", "tr", "br", "bl"].map(k => `${qr.corners[k].x},${qr.corners[k].y}`).join(" ")} fill="none" stroke="#1FA855" strokeWidth={img.w / 200} />
          {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={img.w / 100} fill={COLORS[Math.floor(i / 2)]} stroke="#fff" strokeWidth={img.w / 400} />)}
          {[0, 2].map(i => pts[i + 1] && <line key={i} x1={pts[i].x} y1={pts[i].y} x2={pts[i + 1].x} y2={pts[i + 1].y} stroke={COLORS[i / 2]} strokeWidth={img.w / 300} />)}
        </svg>
      </div>
      <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
        <button className="btn ghost sm" disabled={!pts.length} onClick={() => setPts(pts.slice(0, -1))}>Undo last tap</button>
        <button className="btn ghost sm" disabled={!pts.length} onClick={() => setPts([])}>Clear taps</button>
        <button className="btn" disabled={pts.length < V.taps.length || busy} onClick={submit}>{busy ? "Checking the QR..." : pts.length < V.taps.length ? `Tap ${V.taps.length - pts.length} more point${V.taps.length - pts.length > 1 ? "s" : ""} on the photo` : "Verify scale and measure"}</button>
      </div>
    </div>}
  </div>;
}
