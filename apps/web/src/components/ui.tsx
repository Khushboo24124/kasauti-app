// Small shared pieces: file pickers, voice recorder, evidence gallery, timeline, checklist.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { compress, fileToDataUrl, toWav } from "../lib/media";
import { when } from "../lib/format";

/** Camera / file button. Photos are compressed; videos and audio go as they are. */
/** max: longest side in px for photos; documents with small print (ID, bill, lab report) use a larger size. */
/** Photo button. Images: "label" opens the camera inside the app (phone or laptop), "From gallery" picks a saved photo.
 *  Video and audio: the phone's own picker (it offers the camera there). */
export function Pick({ label, accept = "image/*", disabled, onData, ghost, max = 1600 }: { label: string; accept?: string; disabled?: boolean; ghost?: boolean; max?: number; onData: (dataUrl: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [cam, setCam] = useState(false);
  const image = accept.startsWith("image");
  const canCam = image && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  return <>
    <input ref={ref} type="file" accept={accept} {...(image ? {} : { capture: "environment" as const })} hidden onChange={async e => {
      const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
      onData(f.type.startsWith("image/") ? await compress(f, max) : await fileToDataUrl(f));
    }} />
    <button className={`btn sm${ghost ? " ghost" : ""}`} disabled={disabled} onClick={() => canCam ? setCam(true) : ref.current?.click()}>{label}</button>
    {canCam && <button className="btn sm ghost" disabled={disabled} title="Pick a saved photo" onClick={() => ref.current?.click()}>From gallery</button>}
    {cam && <Camera max={max} onClose={() => setCam(false)} onShot={u => { setCam(false); onData(u); }} onFail={() => { setCam(false); ref.current?.click(); }} />}
  </>;
}

/** Live camera in a full-screen box: back camera on phones, webcam on laptops. */
function Camera({ max, onShot, onClose, onFail }: { max: number; onShot: (dataUrl: string) => void; onClose: () => void; onFail: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then(s => { if (stop) { s.getTracks().forEach(t => t.stop()); return; } stream = s; const v = video.current!; v.srcObject = s; v.play().catch(() => {}); setReady(true); })
      .catch(() => { if (!stop) { alert("Camera not available here. Pick a saved photo instead."); onFail(); } });
    return () => { stop = true; stream?.getTracks().forEach(t => t.stop()); };
  }, []); // eslint-disable-line
  const shoot = async () => {
    const v = video.current!; if (!v.videoWidth) return;
    const cv = document.createElement("canvas"); cv.width = v.videoWidth; cv.height = v.videoHeight;
    cv.getContext("2d")!.drawImage(v, 0, 0);
    const blob: Blob = await new Promise(res => cv.toBlob(b => res(b!), "image/jpeg", 0.92));
    onShot(await compress(new File([blob], "camera.jpg", { type: "image/jpeg" }), max));
  };
  return <div className="noprint" style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(0,0,0,.92)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 14 }}>
    <video ref={video} playsInline muted style={{ maxWidth: "100%", maxHeight: "72vh", borderRadius: 12, background: "#000" }} />
    {!ready && <div style={{ color: "#fff" }}>Opening the camera...</div>}
    <div className="row" style={{ gap: 12 }}>
      <button className="btn gold" disabled={!ready} onClick={shoot}>Take photo</button>
      <button className="btn ghost" style={{ color: "#fff", borderColor: "rgba(255,255,255,.5)" }} onClick={onClose}>Cancel</button>
    </div>
  </div>;
}

/** Voice note of the jeweller's judgement, recorded in the browser (falls back to picking an audio file). */
export function VoiceNote({ disabled, onData, label = "Record voice note" }: { disabled?: boolean; onData: (dataUrl: string) => void; label?: string }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  useEffect(() => { if (!rec) return; const t = setInterval(() => setSecs(s => s + 1), 1000); return () => clearInterval(t); }, [rec]);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream); const parts: Blob[] = [];
      r.ondataavailable = e => parts.push(e.data);
      r.onstop = async () => { stream.getTracks().forEach(t => t.stop()); onData(await fileToDataUrl(await toWav(new Blob(parts, { type: r.mimeType || "audio/webm" })))); };
      r.start(); setSecs(0); setRec(r);
    } catch { alert("Microphone not available. Use 'Pick an audio file' instead."); }
  };
  // a picked recording is turned into WAV as well, so the verdict can be listened to
  const picked = async (dataUrl: string) => onData(await fileToDataUrl(await toWav(await (await fetch(dataUrl)).blob())));
  return <div className="row wrap" style={{ gap: 8 }}>
    {!rec ? <button className="btn sm" disabled={disabled} onClick={start}>{label}</button>
      : <button className="btn sm green" onClick={() => { rec.stop(); setRec(null); }}>Stop and save ({secs}s)</button>}
    <Pick label="Pick an audio file" accept="audio/*" ghost disabled={disabled || !!rec} onData={picked} />
  </div>;
}

export type FileRef = { id: string; kind: string; mime: string; url: string; at: string; meta?: any };
const KIND: Record<string, string> = { photo: "Piece", video: "Video", scale: "On the mat", view: "Mat, other angle", weight: "Weight", less: "Stones / dirt", bill: "Old bill", bis: "BIS CARE", report: "Test report", machine_video: "Machine video", test_photo: "Test photo", voice: "Voice note", after: "Weight after test", release_weight: "Weight at release", release_photo: "Release photo", melt: "Melting", id_doc: "ID document", out_weight: "Weight out", out_photo: "Photo out", back_weight: "Weight back", back_photo: "Photo back", melt_weight: "Melted weight", melt_report: "Melt report" };
export function Gallery({ files, only, article, onRemove, newSince }: { files: FileRef[]; only?: string[]; article?: string; onRemove?: (f: FileRef) => void; newSince?: string | null }) {
  const isNew = (f: any) => !!newSince && !!f.at && new Date(f.at) > new Date(newSince);
  const list = files.filter(f => (!only || only.includes(f.kind)) && (!article || (f.meta?.articleId ?? "A1") === article));
  if (!list.length) return null;
  return <div className="row wrap" style={{ gap: 8 }}>
    {list.map(f => <a key={f.id} href={f.url} target="_blank" rel="noreferrer" className="card flat" style={{ padding: 6, width: 112, textDecoration: "none", color: "inherit", ...(isNew(f) ? { borderColor: "var(--gold)", borderWidth: 2 } : {}) }}>
      {f.mime.startsWith("image/") ? <img src={f.url} alt={f.kind} style={{ width: "100%", height: 76, objectFit: "cover", borderRadius: 8 }} />
        : f.mime.startsWith("audio/") ? <audio src={f.url} controls style={{ width: "100%" }} />
        : <div className="center tiny" style={{ height: 76, display: "grid", placeItems: "center", background: "#F4EDE2", borderRadius: 8 }}>{f.mime.startsWith("video/") ? "Video" : "File"}</div>}
      <div className="tiny">{isNew(f) && <b style={{ color: "#8A5A00" }}>New · </b>}{KIND[f.kind] ?? f.kind}{f.meta?.simulated ? " · SIMULATED" : ""}</div>
      {onRemove && <button className="btn sm ghost" style={{ marginTop: 4, width: "100%", padding: "2px 4px", fontSize: 12 }}
        onClick={e => { e.preventDefault(); e.stopPropagation(); if (confirm("Remove this upload? It stays in the timeline as removed.")) onRemove(f); }}>Remove</button>}
    </a>)}
  </div>;
}

export function Timeline({ events, newSince }: { events: { at: string; actor: string; kind: string; note: string | null }[]; newSince?: string | null }) {
  const isNew = (e: any) => !!newSince && new Date(e.at) > new Date(newSince);
  return <div className="stack" style={{ gap: 4 }}>
    {events.map((e, i) => <div key={i} className="small" style={{ display: "flex", gap: 8, ...(isNew(e) ? { background: "#FBF1D9", borderRadius: 6, padding: "2px 4px" } : {}) }}>
      <span className="tiny muted" style={{ minWidth: 92 }}>{when(e.at)}</span>
      <span><b>{e.actor}</b> {e.kind.replace(/^evidence:/, "added ").replace(/[-_]/g, " ")}{e.note ? `: ${e.note}` : ""}</span>
    </div>)}
  </div>;
}

export function Checklist({ items }: { items: [string, boolean][] }) {
  return <div className="stack" style={{ gap: 3 }}>
    {items.map(([t, ok]) => <div key={t} className="small" style={{ color: ok ? "var(--fair)" : "var(--muted)" }}>{ok ? "Done" : "To do"} · {t}</div>)}
  </div>;
}

export function Msg({ text, bad }: { text: string | null; bad?: boolean }) {
  return text ? <div className={bad ? "err" : "small"} style={bad ? undefined : { color: "var(--fair)" }}>{text}</div> : null;
}

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: [T, ReactNode][]; onChange: (v: T) => void }) {
  return <div className="tabs">{options.map(([v, l]) => <button key={v} className={`chip${v === value ? " on" : ""}`} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

export const Back = ({ onClick, label = "Back" }: { onClick: () => void; label?: string }) =>
  <button className="btn sm ghost" style={{ color: "#fff", borderColor: "rgba(255,255,255,.3)" }} onClick={onClick}>{label}</button>;
