// Size on the Kasauti A4 mat. The 4 corner QRs are found in the photo, then checked by the server
// (issued to this shop, signed, unexpired, not withdrawn, printed at true size); the photo is flattened through them,
// so a slightly tilted phone still measures right. Height is optional (piece turned on its side on the mat).
import { useState } from "react";
import { Pick } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { demoMatPhoto } from "../../lib/media";
import { findMatQrs, type FoundQr, type P } from "../../lib/mat";

type Mode = "lw" | "height" | "view";
const MODES: Record<Mode, { title: string; taps: string[]; keys: string[]; hint: string }> = {
  lw: { title: "Length and width", taps: ["length: one end", "length: other end", "width: one side", "width: other side"], keys: ["length", "width"], hint: "Piece lying flat inside the box, photo from straight above, all 4 corner QRs in the photo." },
  height: { title: "Height (optional)", taps: ["height: one side", "height: other side"], keys: ["height"], hint: "Turn the piece on its side on the mat, photo from above, then tap across its thickness." },
  view: { title: "Photo from another angle", taps: [], keys: [], hint: "Extra evidence for big pieces: any angle, at least one mat QR visible. Nothing is measured." },
};
const COLORS = ["#5B1A1A", "#C08A1E"];

export function ScaleStep({ deal, article, locked, onDone }: { deal: any; article: any; locked: boolean; onDone: (d: any) => void }) {
  const [mode, setMode] = useState<Mode>(article.size?.mm?.length ? "height" : "lw");
  const [img, setImg] = useState<{ url: string; w: number; h: number } | null>(null);
  const [qrs, setQrs] = useState<FoundQr[]>([]);
  const [pts, setPts] = useState<P[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sim, setSim] = useState(false);
  const M = MODES[mode];

  const reset = () => { setImg(null); setQrs([]); setPts([]); setMsg(null); };
  const load = async (url: string, simulated = false) => {
    reset(); setSim(simulated);
    const im = await new Promise<HTMLImageElement>(r => { const i = new Image(); i.onload = () => r(i); i.src = url; });
    const found = findMatQrs(im);
    setImg({ url, w: im.naturalWidth, h: im.naturalHeight }); setQrs(found);
    if (mode !== "view" && found.length < 4) setMsg(`Found ${found.length} of the 4 corner QRs. Keep the whole mat in the photo, corners uncovered, and shoot from above.`);
    if (mode === "view" && !found.length) setMsg("No mat QR found. Keep at least one corner of the Kasauti mat in the photo.");
  };
  const demo = async () => {
    const m = await shopApi<any>("/shop/scales", { body: {} });
    await shopApi(`/shop/scales/${m.id}/confirm-print`, { body: { tenCm: true } }); // demo shop only: the drawn mat is exact
    await load(await demoMatPhoto(m, mode), true);
  };
  const submit = async () => {
    if (!img) return;
    setBusy(true); setMsg(null);
    const points: Record<string, P[]> = {};
    M.keys.forEach((k, i) => { points[k] = [pts[i * 2], pts[i * 2 + 1]]; });
    try {
      const d = await shopApi(`/shop/deals/${deal.id}/evidence`, { body: { articleId: article.id, kind: mode === "view" ? "view" : "scale", measure: mode, dataUrl: img.url, qrs, points, simulate: sim } });
      reset(); onDone(d);
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const mm = article.size?.mm;
  const ready = mode === "view" ? qrs.length > 0 : qrs.length >= 4;
  const left = M.taps.length - pts.length;
  return <div className="stack">
    {mm && <div className="small"><b>Measured:</b> length {mm.length ?? "?"} mm · width {mm.width ?? "?"} mm{mm.height ? ` · height ${mm.height} mm` : ""} <span className="tiny muted">(mat {article.size.scaleId})</span></div>}
    <div className="seg" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
      {(Object.keys(MODES) as Mode[]).map(v => <button key={v} className={mode === v ? "on" : ""} onClick={() => { setMode(v); reset(); }}>{MODES[v].title}{v === "lw" && mm?.length ? " (again)" : ""}</button>)}
    </div>
    <div className="small muted">{M.hint}</div>
    <div className="row wrap" style={{ gap: 8 }}>
      <Pick label="Photo on the Kasauti mat" disabled={locked || busy} onData={u => load(u)} />
      {deal.isDemo && <button className="btn sm ghost" disabled={locked || busy} onClick={demo}>Demo: SIMULATED mat photo</button>}
    </div>
    {msg && <div className="err">{msg}</div>}
    {img && <div className="stack">
      {ready && mode !== "view" && <div className="small" style={{ color: "var(--fair)" }}>All 4 corner QRs found (green). Now tap on the photo: <b>{M.taps[pts.length] ?? "all points marked"}</b> ({pts.length} of {M.taps.length})</div>}
      <div style={{ position: "relative", display: "inline-block", alignSelf: "flex-start", maxWidth: "100%" }}>
        <img src={img.url} alt="piece on the mat" style={{ display: "block", maxWidth: "100%", maxHeight: "65vh", width: "auto", height: "auto", cursor: ready && left > 0 ? "crosshair" : "default", borderRadius: 10 }}
          onClick={e => { if (!ready || left <= 0) return; const r = (e.target as HTMLImageElement).getBoundingClientRect(); setPts([...pts, { x: (e.clientX - r.left) / r.width * img.w, y: (e.clientY - r.top) / r.height * img.h }]); }} />
        <svg viewBox={`0 0 ${img.w} ${img.h}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
          {qrs.map(q => <polygon key={q.text} points={q.corners.map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#1FA855" strokeWidth={img.w / 150} />)}
          {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={img.w / 100} fill={COLORS[Math.floor(i / 2)]} stroke="#fff" strokeWidth={img.w / 400} />)}
          {[0, 2].map(i => pts[i + 1] && <line key={i} x1={pts[i].x} y1={pts[i].y} x2={pts[i + 1].x} y2={pts[i + 1].y} stroke={COLORS[i / 2]} strokeWidth={img.w / 300} />)}
        </svg>
      </div>
      <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
        {mode !== "view" && <><button className="btn ghost sm" disabled={!pts.length} onClick={() => setPts(pts.slice(0, -1))}>Undo last tap</button>
          <button className="btn ghost sm" disabled={!pts.length} onClick={() => setPts([])}>Clear taps</button></>}
        <button className="btn" disabled={!ready || left > 0 || busy} onClick={submit}>{busy ? "Checking the mat..." : !ready ? "Mat not found in this photo" : left > 0 ? `Tap ${left} more point${left > 1 ? "s" : ""} on the photo` : mode === "view" ? "Save this photo" : "Verify mat and measure"}</button>
      </div>
    </div>}
  </div>;
}
