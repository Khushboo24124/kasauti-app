// Small shared pieces: file pickers, voice recorder, evidence gallery, timeline, checklist.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { compress, fileToDataUrl } from "../lib/media";
import { when } from "../lib/format";

/** Camera / file button. Photos are compressed; videos and audio go as they are. */
/** max: longest side in px for photos; documents with small print (ID, bill, lab report) use a larger size. */
export function Pick({ label, accept = "image/*", disabled, onData, ghost, max = 1600 }: { label: string; accept?: string; disabled?: boolean; ghost?: boolean; max?: number; onData: (dataUrl: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return <>
    <input ref={ref} type="file" accept={accept} capture="environment" hidden onChange={async e => {
      const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
      onData(f.type.startsWith("image/") ? await compress(f, max) : await fileToDataUrl(f));
    }} />
    <button className={`btn sm${ghost ? " ghost" : ""}`} disabled={disabled} onClick={() => ref.current?.click()}>{label}</button>
  </>;
}

/** Voice note of the jeweller's judgement, recorded in the browser (falls back to picking an audio file). */
export function VoiceNote({ disabled, onData }: { disabled?: boolean; onData: (dataUrl: string) => void }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  useEffect(() => { if (!rec) return; const t = setInterval(() => setSecs(s => s + 1), 1000); return () => clearInterval(t); }, [rec]);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream); const parts: Blob[] = [];
      r.ondataavailable = e => parts.push(e.data);
      r.onstop = async () => { stream.getTracks().forEach(t => t.stop()); onData(await fileToDataUrl(new Blob(parts, { type: r.mimeType || "audio/webm" }))); };
      r.start(); setSecs(0); setRec(r);
    } catch { alert("Microphone not available. Use 'Pick an audio file' instead."); }
  };
  return <div className="row wrap" style={{ gap: 8 }}>
    {!rec ? <button className="btn sm" disabled={disabled} onClick={start}>Record voice note</button>
      : <button className="btn sm green" onClick={() => { rec.stop(); setRec(null); }}>Stop and save ({secs}s)</button>}
    <Pick label="Pick an audio file" accept="audio/*" ghost disabled={disabled || !!rec} onData={onData} />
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
