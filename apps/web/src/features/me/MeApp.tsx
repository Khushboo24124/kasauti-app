// Customer app (/me). Sign in with name, mobile and address (mobile checked by OTP). Then:
// My records (every Kasauti shop, matched by the verified mobile), At the counter (scan the shop's QR to follow
// the deal happening now) and the assistant, which opens from every screen. The customer can only read records;
// "Something looks wrong" sends a message to the shop and changes nothing.
import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Header, Field, Nav } from "../../components/layout";
import { Msg } from "../../components/ui";
import { IconBook, IconCamera, IconChat, IconX } from "../../components/icons";
import { custApi, setCustToken, useCustToken } from "../../lib/custSession";
import { api } from "../../lib/api";
import { go, usePath } from "../../lib/router";
import { when } from "../../lib/format";
import { statusBadge } from "../customers/labels";
import { Report } from "../report/Report";
import { LANGS, setLang, useLang, useT, type Lang } from "../../lib/i18n";
import { toWav } from "../../lib/media";

const WAITS = ["otp1", "result", "melt", "otp2", "release", "unlock"];

/** Language choice, shown on every customer screen. */
function LangPick({ dark }: { dark?: boolean }) {
  const lang = useLang(), t = useT();
  return <select aria-label={t("language")} className="in" value={lang} onChange={e => setLang(e.target.value as Lang)}
    style={{ width: "auto", padding: "4px 8px", fontSize: 14, ...(dark ? { background: "transparent", color: "#fff", borderColor: "rgba(255,255,255,.4)" } : {}) }}>
    {LANGS.map(l => <option key={l.id} value={l.id} style={{ color: "#000" }}>{l.name}</option>)}
  </select>;
}

export function MeApp() {
  const path = usePath();
  const token = useCustToken();
  const p = path.split("/").filter(Boolean); // ["me", ...]
  const [chat, setChat] = useState(false);
  const t = useT();
  if (!token) return <div className="app"><Header sub={t("forCustomers")} home="/me" right={<LangPick dark />} /><CustLogin /></div>;
  const NAV = [
    { id: "records", icon: <IconBook size={20} />, label: t("navRecords"), to: "/me" },
    { id: "counter", icon: <IconCamera size={20} />, label: t("navCounter"), to: "/me/counter" },
  ];
  const dealId = p[1] === "r" ? p[2] : null;
  const el = p[1] === "r" ? <Record id={p[2]} /> : p[1] === "shop" ? <ShopPage code={p[2]} /> : p[1] === "counter" ? <Counter /> : <Records />;
  return <div className="app">
    <Header sub={t("myGoldRecords")} home="/me" right={<div className="row" style={{ gap: 6 }}><LangPick dark /><button className="btn sm ghost" style={{ color: "#fff", borderColor: "rgba(255,255,255,.4)" }} onClick={() => { if (confirm(t("signOutAsk"))) setCustToken(null); }}>{t("signOut")}</button></div>} />
    <div className="page">{el}</div>
    {!chat && <button className="btn gold noprint" aria-label={t("askAssistant")} onClick={() => setChat(true)}
      style={{ position: "fixed", right: 16, bottom: 84, zIndex: 20, borderRadius: 999, boxShadow: "0 6px 18px rgba(0,0,0,.2)" }}><IconChat size={20} /> {t("ask")}</button>}
    {chat && <Assistant dealId={dealId} onClose={() => setChat(false)} />}
    <Nav items={NAV} active={p[1] === "counter" || p[1] === "shop" ? "counter" : "records"} />
  </div>;
}

// ---------- sign in ----------
function CustLogin() {
  const t = useT();
  const [f, setF] = useState({ name: "", phone: "", address: "" });
  const [sent, setSent] = useState<{ how: string; demoOtp?: string; sent: boolean } | null>(null);
  const [otp, setOtp] = useState("");
  const [err, setErr] = useState<{ m: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const bad = (k: string) => (err?.field === k ? "in bad" : "in");
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(null); try { await fn(); } catch (e: any) { setErr({ m: e.message, field: e.field }); } setBusy(false); };
  const send = () => run(async () => { setSent(await api<any>("/cust/otp", { body: f })); setOtp(""); });
  const verify = () => run(async () => { const r = await api<{ token: string }>("/cust/verify", { body: { phone: f.phone, otp } }); setCustToken(r.token); });
  return <div className="page">
    <div>
      <h2 className="serif">{t("loginTitle")}</h2>
      <p className="small muted" style={{ margin: "6px 0 0" }}>{t("loginIntro")}</p>
    </div>
    <div className="card stack">
      <Field label={t("yourName")}><input className={bad("name")} value={f.name} disabled={!!sent} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <Field label={t("mobile")} hint={t("mobileHint")}><input className={bad("phone")} inputMode="tel" value={f.phone} disabled={!!sent} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label={t("address")}><input className={bad("address")} value={f.address} disabled={!!sent} onChange={e => setF({ ...f, address: e.target.value })} /></Field>
      {!sent ? <button className="btn block" disabled={busy} onClick={send}>{t("sendOtp")}</button> : <>
        <div className="small">{sent.sent ? t("otpSentOn", { how: sent.how }) : sent.how}</div>
        {sent.demoOtp && <div className="sim-banner">{t("demoOtp", { otp: sent.demoOtp })}</div>}
        <Field label={t("otp")}><input className={bad("otp")} inputMode="numeric" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} /></Field>
        <button className="btn block" disabled={busy || otp.length !== 6} onClick={verify}>{t("verifyOpen")}</button>
        <button className="btn ghost sm" disabled={busy} onClick={() => { setSent(null); setOtp(""); }}>{t("changeDetails")}</button>
      </>}
      {err && <div className="err">{err.m}</div>}
    </div>
    <div className="tiny muted">{t("neverShare")}</div>
    <button className="btn ghost block" onClick={() => go("/")}>{t("iAmJeweller")}</button>
  </div>;
}

// ---------- my records ----------
function RecordCard({ r }: { r: any }) {
  const t = useT();
  return <button className="tile" onClick={() => go(`/me/r/${r.id}`)} style={{ alignItems: "flex-start" }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div className="row wrap" style={{ gap: 6 }}>
        <b>{r.shop.name}</b>
        {r.isNew && <span className="badge warn">{t("new")}</span>}
        {r.waitingForYou && <span className="badge red">{t("waitingFor", { what: t(WAITS.includes(r.waitingForYou) ? `wait.${r.waitingForYou}` : "otp") })}</span>}
        {(r.simulated || r.shop.isDemo) && <span className="badge">{r.shop.isDemo ? t("demoShop") : t("simulated")}</span>}
      </div>
      <span>{t(`mode.${r.mode}`)} · {r.pieces.join(", ") || t("noPieces")} · {r.shop.city}</span>
      <div className="tiny muted">{t("started", { when: when(r.createdAt) })}{r.changedAt ? ` · ${t("lastChange", { when: when(r.changedAt) })}` : ""}</div>
      {r.amount && <div className="small"><b>₹{r.amount}</b> {r.who}</div>}
    </div>
    <span className={statusBadge(r.status, r.paused)}>{t(`status.${r.status}`)}</span>
  </button>;
}

function Records() {
  const t = useT();
  const [me, setMe] = useState<any>(null);
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    custApi("/me").then(setMe, () => {});
    const load = () => custApi<any[]>("/me/records").then(setList, e => setErr(e.message));
    load(); const t = setInterval(load, 15000); return () => clearInterval(t);
  }, []);
  return <>
    <div><h2 className="serif" style={{ marginBottom: 2 }}>{t("namaste")}{me ? `, ${me.name}` : ""}</h2>
      <div className="small muted">{t("recordsFor", { phone: me?.phone ?? "..." })}</div></div>
    {err && <div className="err">{err}</div>}
    {!list ? <div className="muted">{t("loading")}</div> : !list.length ? <div className="card small">{t("noRecords")}</div>
      : <div className="stack">{list.map(r => <RecordCard key={r.id} r={r} />)}</div>}
  </>;
}

// ---------- one record (read-only), with "something looks wrong" ----------
function Record({ id, embedded }: { id: string; embedded?: boolean }) {
  const t = useT();
  const [since, setSince] = useState<string | null | undefined>(undefined);
  const first = useRef(true);
  useEffect(() => { first.current = true; setSince(undefined); }, [id]);
  const load = async () => {
    const r = await custApi<any>(`/me/records/${id}`);
    // first visit: nothing is "new" yet; what the shop adds while the page is open is marked
    const latest = [...r.events.map((e: any) => e.at), ...r.files.map((f: any) => f.at)].sort().pop() ?? r.createdAt;
    if (first.current) { first.current = false; setSince(r.seenAt ?? latest); custApi(`/me/records/${id}/seen`, { body: {} }).catch(() => {}); }
    return r;
  };
  return <>
    {!embedded && <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => history.length > 1 ? history.back() : go("/me")}>{t("back")}</button>}
    <Report key={id} id={id} cust={{ load, newSince: since, top: (r, reload) => <RecordTop r={r} since={since} reload={reload} /> }} />
  </>;
}

function RecordTop({ r, since, reload }: { r: any; since: string | null | undefined; reload: () => void }) {
  const t = useT();
  const open = !["closed", "released", "stopped"].includes(r.status);
  const fresh = since === undefined ? [] : r.events.filter((e: any) => !since || new Date(e.at) > new Date(since));
  return <div className="stack">
    {open && r.otpPurpose && WAITS.includes(r.otpPurpose) && <div className="card stack" style={{ borderColor: "var(--gold)" }}>
      <b>{t("shopWaiting", { what: t(`wait.${r.otpPurpose}`) })}</b>
      <div className="small">{t("checkFirst")}</div>
    </div>}
    {open && <div className="tiny muted">{t("updatesItself")}</div>}
    {since !== undefined && since && fresh.length > 0 && <div className="small" style={{ background: "#FBF1D9", borderRadius: 8, padding: "6px 10px" }}>{t("changesSince", { n: fresh.length, when: when(since) })}</div>}
    <Concerns r={r} reload={reload} />
  </div>;
}

function Concerns({ r, reload }: { r: any; reload: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [m, setM] = useState(""), [fileId, setFileId] = useState("");
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true); setMsg(null);
    try { await custApi(`/me/records/${r.id}/concern`, { body: { message: m, fileId: fileId || undefined } }); setM(""); setFileId(""); setOpen(false); setMsg({ text: t("sentToShop") }); reload(); }
    catch (e: any) { setMsg({ text: e.message, bad: true }); }
    setBusy(false);
  };
  return <div className="card stack">
    {r.concerns.map((k: any) => <div key={k.id} className="small stack" style={{ gap: 2, borderBottom: "1px dashed #E5D9C3", paddingBottom: 6 }}>
      <div><b>{t("youWrote")}</b> <span className="tiny muted">{when(k.at)}</span>: {k.message}</div>
      {k.reply ? <div><b>{t("shopReplied")}</b> <span className="tiny muted">{when(k.repliedAt)}</span>: {k.reply}</div> : <div className="tiny muted">{t("waitingReply")}</div>}
    </div>)}
    {!open ? <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>{t("somethingWrong")}</button> : <>
      <b className="small">{t("whatWrong")}</b>
      <select className="in" value={fileId} onChange={e => setFileId(e.target.value)}>
        <option value="">{t("wholeRecord")}</option>
        {r.files.map((f: any, i: number) => <option key={f.id} value={f.id}>{i + 1}. {f.kind.replace(/_/g, " ")}{f.meta?.articleId ? ` (${r.data.articles.find((a: any) => a.id === f.meta.articleId)?.label ?? ""})` : ""} · {when(f.at)}</option>)}
      </select>
      <textarea className="in" rows={3} placeholder={t("wrongPlaceholder")} value={m} onChange={e => setM(e.target.value)} />
      <div className="row" style={{ gap: 8 }}><button className="btn sm" disabled={busy} onClick={send}>{t("sendToShop")}</button><button className="btn sm ghost" onClick={() => setOpen(false)}>{t("cancel")}</button></div>
      <div className="tiny muted">{t("onlyMessage")}</div>
    </>}
    {msg && <Msg text={msg.text} bad={msg.bad} />}
  </div>;
}

// ---------- at the counter: scan the shop's QR ----------
export const codeFromQr = (t: string) => (/\/me\/shop\/([A-Za-z0-9]{6,20})/.exec(t)?.[1] ?? (/^[A-Za-z0-9]{12}$/.test(t.trim()) ? t.trim() : null))?.toUpperCase() ?? null;

function Counter() {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null, timer = 0, stop = false;
    const cv = document.createElement("canvas"), ctx = cv.getContext("2d", { willReadFrequently: true })!;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "environment" } }).then(s => {
      if (stop) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s; const v = video.current!; v.srcObject = s; v.play().catch(() => {});
      timer = window.setInterval(() => {
        if (!v.videoWidth) return;
        cv.width = 480; cv.height = Math.round(480 * v.videoHeight / v.videoWidth);
        ctx.drawImage(v, 0, 0, cv.width, cv.height);
        const q = jsQR(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
        const c = q && codeFromQr(q.data);
        if (c) go(`/me/shop/${c}`); else if (q) setErr(t("notShopQr"));
      }, 300);
    }, () => { setErr(t("cameraNo")); setOn(false); });
    return () => { stop = true; clearInterval(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, [on]); // eslint-disable-line
  return <>
    <div><h2 className="serif" style={{ marginBottom: 2 }}>{t("counterTitle")}</h2>
      <div className="small muted">{t("counterIntro")}</div></div>
    <div className="card stack">
      {on ? <video ref={video} playsInline muted style={{ width: "100%", borderRadius: 12, background: "#000" }} /> : <button className="btn block" onClick={() => { setErr(null); setOn(true); }}><IconCamera size={18} /> {t("scanQr")}</button>}
      {on && <button className="btn ghost sm" onClick={() => setOn(false)}>{t("stopCamera")}</button>}
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ gap: 8 }}>
        <input className="in" placeholder={t("typeCode")} value={code} onChange={e => setCode(e.target.value.toUpperCase())} />
        <button className="btn sm" disabled={code.length < 6} onClick={() => go(`/me/shop/${code}`)}>{t("open")}</button>
      </div>
    </div>
  </>;
}

function ShopPage({ code }: { code: string }) {
  const t = useT();
  const [s, setS] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const load = () => custApi(`/me/shop/${code}`).then(setS, e => setErr(e.message));
    load(); const t = setInterval(load, 5000); return () => clearInterval(t);
  }, [code]);
  if (err) return <><div className="err">{err}</div><button className="btn sm ghost" onClick={() => go("/me/counter")}>{t("scanAgain")}</button></>;
  if (!s) return <div className="muted">{t("loading")}</div>;
  const others = s.records.filter((r: any) => r.id !== s.current?.id);
  return <>
    <div className="card stack">
      <div className="row wrap" style={{ gap: 6 }}><h2 className="serif" style={{ margin: 0 }}>{s.shop.name}</h2>{s.shop.isDemo && <span className="badge">{t("demoShop")}</span>}</div>
      <div className="small muted">{s.shop.city}{s.shop.gstin ? ` · GSTIN ${s.shop.gstin}` : ""}{s.shop.bisReg ? ` · BIS reg ${s.shop.bisReg}` : ""}</div>
    </div>
    {s.current ? <><h3 style={{ margin: 0 }}>{t("goingOn")}</h3><Record id={s.current.id} embedded /></>
      : <div className="card small">{t("nothingNow", { phone: s.phone })}</div>}
    {others.length > 0 && <><h3 style={{ margin: 0 }}>{t("earlierHere")}</h3><div className="stack">{others.map((r: any) => <RecordCard key={r.id} r={r} />)}</div></>}
  </>;
}

// ---------- assistant ----------
type Line = { role: "user" | "model"; text: string; voice?: boolean };
let history_: Line[] = []; // kept while the app is open, across screens

function Assistant({ dealId, onClose }: { dealId: string | null; onClose: () => void }) {
  const t = useT(), lang = useLang();
  const [lines, setLines] = useState<Line[]>(history_);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { history_ = lines; end.current?.scrollIntoView({ block: "end" }); }, [lines, busy]);
  const ask = async (text: string, audio?: string) => {
    const tx = text.trim(); if ((!tx && !audio) || busy) return;
    const mine: Line = audio ? { role: "user", text: t("voiceQuestion"), voice: true } : { role: "user", text: tx };
    const next = [...lines, mine];
    setLines(next); setQ(""); setBusy(true); setErr(null);
    try {
      const r = await custApi<{ answer: string; heard?: string }>("/me/assistant", { body: { messages: next.map(l => ({ role: l.role, text: l.text })), dealId, lang, audio } });
      setLines([...next.slice(0, -1), r.heard ? { ...mine, text: r.heard } : mine, { role: "model", text: r.answer }]);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const starters = dealId ? ["s.rec1", "s.rec2", "s.rec3"].map(k => t(k)) : ["s.gen1", "s.gen2", "s.gen3"].map(k => t(k));
  return <div className="noprint" style={{ position: "fixed", inset: "auto 0 0 0", top: "12vh", zIndex: 30, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
    <div className="card" style={{ width: "100%", maxWidth: 520, display: "flex", flexDirection: "column", borderRadius: "18px 18px 0 0", padding: 0, pointerEvents: "auto", boxShadow: "0 -8px 30px rgba(0,0,0,.25)" }}>
      <div className="between" style={{ padding: "12px 14px", borderBottom: "1px solid var(--line)" }}>
        <div><b>{t("aiTitle")}</b><div className="tiny muted">{t("aiSub")}</div></div>
        <div className="row" style={{ gap: 6 }}><LangPick /><button className="btn sm ghost" aria-label="Close" onClick={onClose}><IconX size={16} /></button></div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "grid", gap: 8, alignContent: "start" }}>
        {!lines.length && <div className="stack">
          <div className="small">{t("aiIntro")}</div>
          <div className="chips">{starters.map(s => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}</div>
        </div>}
        {lines.map((l, i) => <div key={i} className="small" style={{ justifySelf: l.role === "user" ? "end" : "start", maxWidth: "85%", whiteSpace: "pre-wrap", padding: "8px 11px", borderRadius: 12, background: l.role === "user" ? "var(--maroon)" : "#F4EDE2", color: l.role === "user" ? "#fff" : "inherit" }}>{l.role === "model" ? <Rich text={l.text} /> : l.text}</div>)}
        {busy && <div className="small muted">{t("aiThinking")}</div>}
        {err && <div className="err">{err}</div>}
        <div ref={end} />
      </div>
      <div className="tiny muted" style={{ padding: "0 14px 6px" }}>{t("aiTrust")}</div>
      <div className="row" style={{ gap: 8, padding: "8px 14px 14px" }}>
        <Mic disabled={busy} onText={tx => setQ(v => (v ? v + " " : "") + tx)} onAudio={a => ask("", a)} onError={m => setErr(m)} />
        <input className="in" placeholder={t("aiPlaceholder")} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter") ask(q); }} />
        <button className="btn sm" disabled={busy || !q.trim()} onClick={() => ask(q)}>{t("send")}</button>
      </div>
    </div>
  </div>;
}

/** Mic for the assistant. Where the browser can turn speech into text (Chrome, Android), the words appear in the box in the
 *  chosen language, to check before sending. Elsewhere the voice is recorded and sent; the assistant listens to it. */
function Mic({ disabled, onText, onAudio, onError }: { disabled?: boolean; onText: (t: string) => void; onAudio: (dataUrl: string) => void; onError: (m: string) => void }) {
  const t = useT(), lang = useLang();
  const [on, setOn] = useState(false);
  const stopRef = useRef<() => void>(() => {});
  const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const start = async () => {
    if (SR) {
      const rec = new SR(); rec.lang = LANGS.find(l => l.id === lang)!.speech; rec.interimResults = false; rec.maxAlternatives = 1;
      rec.onresult = (e: any) => onText(Array.from(e.results).map((r: any) => r[0].transcript).join(" "));
      rec.onerror = (e: any) => { if (e.error !== "no-speech" && e.error !== "aborted") onError(t("micNo")); };
      rec.onend = () => setOn(false);
      stopRef.current = () => rec.stop();
      try { rec.start(); setOn(true); } catch { onError(t("micNo")); }
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream); const parts: Blob[] = [];
      r.ondataavailable = e => parts.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach(x => x.stop()); setOn(false);
        toWav(new Blob(parts, { type: r.mimeType || "audio/webm" })).then(w => { const fr = new FileReader(); fr.onload = () => onAudio(String(fr.result)); fr.readAsDataURL(w); });
      };
      stopRef.current = () => r.stop();
      r.start(); setOn(true);
      setTimeout(() => { if (r.state === "recording") r.stop(); }, 30000); // at most 30 seconds
    } catch { onError(t("micNo")); }
  };
  return <button className={`btn sm${on ? "" : " ghost"}`} disabled={disabled} title={on ? t("listening") : t("speak")} aria-label={on ? t("listening") : t("speak")}
    onClick={() => on ? stopRef.current() : start()} style={on ? { background: "var(--unfair)", borderColor: "var(--unfair)" } : undefined}>
    {on ? t("listening") : <><MicIcon /> {t("speak")}</>}
  </button>;
}
const MicIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0" /><path d="M12 17v4" /></svg>;

/** The assistant writes a little markdown (**bold**, "* " lists): show it as bold text and bullets, not stars. */
function Rich({ text }: { text: string }) {
  const lines = text.replace(/^\s*[*-]\s+/gm, "• ").replace(/^#+\s*/gm, "");
  return <>{lines.split(/(\*\*[^*]+\*\*)/g).map((part, i) => /^\*\*[^*]+\*\*$/.test(part) ? <b key={i}>{part.slice(2, -2)}</b> : part.replace(/\*/g, ""))}</>;
}
