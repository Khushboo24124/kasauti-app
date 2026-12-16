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
import { MODE_LABEL, STATUS_LABEL, statusBadge } from "../customers/labels";
import { Report } from "../report/Report";

const NAV = [
  { id: "records", icon: <IconBook size={20} />, label: "My records", to: "/me" },
  { id: "counter", icon: <IconCamera size={20} />, label: "At the counter", to: "/me/counter" },
];
const WAIT: Record<string, string> = { otp1: "your OTP to agree to testing", result: "your OTP to accept the purity result", melt: "your OTP to agree to melting", otp2: "your final OTP", release: "your OTP to take back the jewellery", unlock: "your OTP to allow a change" };

export function MeApp() {
  const path = usePath();
  const token = useCustToken();
  const p = path.split("/").filter(Boolean); // ["me", ...]
  const [chat, setChat] = useState(false);
  if (!token) return <div className="app"><Header sub="For customers" home="/me" /><CustLogin /></div>;
  const dealId = p[1] === "r" ? p[2] : null;
  const el = p[1] === "r" ? <Record id={p[2]} /> : p[1] === "shop" ? <ShopPage code={p[2]} /> : p[1] === "counter" ? <Counter /> : <Records />;
  return <div className="app">
    <Header sub="My gold records" home="/me" right={<button className="btn sm ghost" style={{ color: "#fff", borderColor: "rgba(255,255,255,.4)" }} onClick={() => { if (confirm("Sign out of Kasauti on this phone?")) setCustToken(null); }}>Sign out</button>} />
    <div className="page">{el}</div>
    {!chat && <button className="btn gold noprint" aria-label="Ask the assistant" onClick={() => setChat(true)}
      style={{ position: "fixed", right: 16, bottom: 84, zIndex: 20, borderRadius: 999, boxShadow: "0 6px 18px rgba(0,0,0,.2)" }}><IconChat size={20} /> Ask</button>}
    {chat && <Assistant dealId={dealId} onClose={() => setChat(false)} />}
    <Nav items={NAV} active={p[1] === "counter" || p[1] === "shop" ? "counter" : "records"} />
  </div>;
}

// ---------- sign in ----------
function CustLogin() {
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
      <h2 className="serif">See your gold records</h2>
      <p className="small muted" style={{ margin: "6px 0 0" }}>Every old gold sale, exchange and gold loan done at a Kasauti shop with your mobile number: photos, weight, purity test, bill and your OTPs. You can only see them; nobody can change them from here.</p>
    </div>
    <div className="card stack">
      <Field label="Your name"><input className={bad("name")} value={f.name} disabled={!!sent} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Mobile number" hint="the number you give at the jewellery shop"><input className={bad("phone")} inputMode="tel" value={f.phone} disabled={!!sent} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label="Address"><input className={bad("address")} value={f.address} disabled={!!sent} onChange={e => setF({ ...f, address: e.target.value })} /></Field>
      {!sent ? <button className="btn block" disabled={busy} onClick={send}>Send OTP</button> : <>
        <div className="small">{sent.sent ? `OTP sent on ${sent.how}.` : sent.how}</div>
        {sent.demoOtp && <div className="sim-banner">Demo OTP: {sent.demoOtp} (WhatsApp is not connected yet, so the OTP is shown here for the prototype)</div>}
        <Field label="OTP"><input className={bad("otp")} inputMode="numeric" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} /></Field>
        <button className="btn block" disabled={busy || otp.length !== 6} onClick={verify}>Verify and open my records</button>
        <button className="btn ghost sm" disabled={busy} onClick={() => { setSent(null); setOtp(""); }}>Change details or send again</button>
      </>}
      {err && <div className="err">{err.m}</div>}
    </div>
    <div className="tiny muted">Never share an OTP with anyone who calls or messages you. Give it only to the shop, at the counter, after you have checked the details.</div>
  </div>;
}

// ---------- my records ----------
function RecordCard({ r }: { r: any }) {
  return <button className="tile" onClick={() => go(`/me/r/${r.id}`)} style={{ alignItems: "flex-start" }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div className="row wrap" style={{ gap: 6 }}>
        <b>{r.shop.name}</b>
        {r.isNew && <span className="badge warn">New</span>}
        {r.waitingForYou && <span className="badge red">Waiting for {WAIT[r.waitingForYou] ?? "your OTP"}</span>}
        {(r.simulated || r.shop.isDemo) && <span className="badge">{r.shop.isDemo ? "Demo shop" : "SIMULATED readings"}</span>}
      </div>
      <span>{MODE_LABEL[r.mode]} · {r.pieces.join(", ") || "no pieces yet"} · {r.shop.city}</span>
      <div className="tiny muted">Started {when(r.createdAt)}{r.changedAt ? ` · last change ${when(r.changedAt)}` : ""}</div>
      {r.amount && <div className="small"><b>₹{r.amount}</b> {r.who}</div>}
    </div>
    <span className={statusBadge(r.status, r.paused)}>{STATUS_LABEL[r.status]}</span>
  </button>;
}

function Records() {
  const [me, setMe] = useState<any>(null);
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    custApi("/me").then(setMe, () => {});
    const load = () => custApi<any[]>("/me/records").then(setList, e => setErr(e.message));
    load(); const t = setInterval(load, 15000); return () => clearInterval(t);
  }, []);
  return <>
    <div><h2 className="serif" style={{ marginBottom: 2 }}>Namaste{me ? `, ${me.name}` : ""}</h2>
      <div className="small muted">Records for mobile {me?.phone ?? "..."} from every shop that uses Kasauti.</div></div>
    {err && <div className="err">{err}</div>}
    {!list ? <div className="muted">Loading...</div> : !list.length ? <div className="card small">No records yet. When a Kasauti shop records a deal with your mobile number, it appears here. At the shop, tap "At the counter" and scan the shop's QR to follow it live.</div>
      : <div className="stack">{list.map(r => <RecordCard key={r.id} r={r} />)}</div>}
  </>;
}

// ---------- one record (read-only), with "something looks wrong" ----------
function Record({ id, embedded }: { id: string; embedded?: boolean }) {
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
    {!embedded && <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => history.length > 1 ? history.back() : go("/me")}>Back</button>}
    <Report key={id} id={id} cust={{ load, newSince: since, top: (r, reload) => <RecordTop r={r} since={since} reload={reload} /> }} />
  </>;
}

function RecordTop({ r, since, reload }: { r: any; since: string | null | undefined; reload: () => void }) {
  const open = !["closed", "released", "stopped"].includes(r.status);
  const fresh = since === undefined ? [] : r.events.filter((e: any) => !since || new Date(e.at) > new Date(since));
  return <div className="stack">
    {open && r.otpPurpose && WAIT[r.otpPurpose] && <div className="card stack" style={{ borderColor: "var(--gold)" }}>
      <b>The shop is waiting for {WAIT[r.otpPurpose]}.</b>
      <div className="small">Check the details below first. Give the OTP only to the shop at the counter. Kasauti never calls you to ask for it.</div>
    </div>}
    {open && <div className="tiny muted">This page updates by itself while the deal is going on.</div>}
    {since !== undefined && since && fresh.length > 0 && <div className="small" style={{ background: "#FBF1D9", borderRadius: 8, padding: "6px 10px" }}>{fresh.length} change{fresh.length > 1 ? "s" : ""} since you last looked ({when(since)}). New photos and timeline lines are marked.</div>}
    <Concerns r={r} reload={reload} />
  </div>;
}

function Concerns({ r, reload }: { r: any; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [m, setM] = useState(""), [fileId, setFileId] = useState("");
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true); setMsg(null);
    try { await custApi(`/me/records/${r.id}/concern`, { body: { message: m, fileId: fileId || undefined } }); setM(""); setFileId(""); setOpen(false); setMsg({ text: "Sent to the shop. Their reply will show here." }); reload(); }
    catch (e: any) { setMsg({ text: e.message, bad: true }); }
    setBusy(false);
  };
  return <div className="card stack">
    {r.concerns.map((k: any) => <div key={k.id} className="small stack" style={{ gap: 2, borderBottom: "1px dashed #E5D9C3", paddingBottom: 6 }}>
      <div><b>You wrote</b> <span className="tiny muted">{when(k.at)}</span>: {k.message}</div>
      {k.reply ? <div><b>Shop replied</b> <span className="tiny muted">{when(k.repliedAt)}</span>: {k.reply}</div> : <div className="tiny muted">Waiting for the shop's reply</div>}
    </div>)}
    {!open ? <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>Something looks wrong? Tell the shop</button> : <>
      <b className="small">What looks wrong?</b>
      <select className="in" value={fileId} onChange={e => setFileId(e.target.value)}>
        <option value="">The whole record</option>
        {r.files.map((f: any, i: number) => <option key={f.id} value={f.id}>{i + 1}. {f.kind.replace(/_/g, " ")}{f.meta?.articleId ? ` (${r.data.articles.find((a: any) => a.id === f.meta.articleId)?.label ?? ""})` : ""} · {when(f.at)}</option>)}
      </select>
      <textarea className="in" rows={3} placeholder="For example: the weight on the scale photo is not my bangle" value={m} onChange={e => setM(e.target.value)} />
      <div className="row" style={{ gap: 8 }}><button className="btn sm" disabled={busy} onClick={send}>Send to the shop</button><button className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button></div>
      <div className="tiny muted">This only sends a message. The record does not change. If you are not satisfied, ask another jeweller or someone you trust before you give any OTP.</div>
    </>}
    {msg && <Msg text={msg.text} bad={msg.bad} />}
  </div>;
}

// ---------- at the counter: scan the shop's QR ----------
export const codeFromQr = (t: string) => (/\/me\/shop\/([A-Za-z0-9]{6,20})/.exec(t)?.[1] ?? (/^[A-Za-z0-9]{12}$/.test(t.trim()) ? t.trim() : null))?.toUpperCase() ?? null;

function Counter() {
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
        if (c) go(`/me/shop/${c}`); else if (q) setErr("This QR is not a Kasauti shop QR.");
      }, 300);
    }, () => { setErr("Camera not available. Allow the camera, or scan the shop QR with your phone camera, or type the code below."); setOn(false); });
    return () => { stop = true; clearInterval(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, [on]);
  return <>
    <div><h2 className="serif" style={{ marginBottom: 2 }}>At the counter</h2>
      <div className="small muted">Scan the Kasauti QR at the shop's counter. You will see what the shop records for you, live: photos, weight, purity test and the bill.</div></div>
    <div className="card stack">
      {on ? <video ref={video} playsInline muted style={{ width: "100%", borderRadius: 12, background: "#000" }} /> : <button className="btn block" onClick={() => { setErr(null); setOn(true); }}><IconCamera size={18} /> Scan the shop's QR</button>}
      {on && <button className="btn ghost sm" onClick={() => setOn(false)}>Stop camera</button>}
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ gap: 8 }}>
        <input className="in" placeholder="Or type the shop code" value={code} onChange={e => setCode(e.target.value.toUpperCase())} />
        <button className="btn sm" disabled={code.length < 6} onClick={() => go(`/me/shop/${code}`)}>Open</button>
      </div>
    </div>
  </>;
}

function ShopPage({ code }: { code: string }) {
  const [s, setS] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const load = () => custApi(`/me/shop/${code}`).then(setS, e => setErr(e.message));
    load(); const t = setInterval(load, 5000); return () => clearInterval(t);
  }, [code]);
  if (err) return <><div className="err">{err}</div><button className="btn sm ghost" onClick={() => go("/me/counter")}>Scan again</button></>;
  if (!s) return <div className="muted">Loading...</div>;
  const others = s.records.filter((r: any) => r.id !== s.current?.id);
  return <>
    <div className="card stack">
      <div className="row wrap" style={{ gap: 6 }}><h2 className="serif" style={{ margin: 0 }}>{s.shop.name}</h2>{s.shop.isDemo && <span className="badge">Demo shop</span>}</div>
      <div className="small muted">{s.shop.city}{s.shop.gstin ? ` · GSTIN ${s.shop.gstin}` : ""}{s.shop.bisReg ? ` · BIS reg ${s.shop.bisReg}` : ""}</div>
    </div>
    {s.current ? <><h3 style={{ margin: 0 }}>Going on now</h3><Record id={s.current.id} embedded /></>
      : <div className="card small">Nothing is going on for your mobile {s.phone} at this shop right now. When the jeweller starts your deal with this number, it opens here by itself.</div>}
    {others.length > 0 && <><h3 style={{ margin: 0 }}>Earlier at this shop</h3><div className="stack">{others.map((r: any) => <RecordCard key={r.id} r={r} />)}</div></>}
  </>;
}

// ---------- assistant ----------
type Line = { role: "user" | "model"; text: string };
let history_: Line[] = []; // kept while the app is open, across screens

function Assistant({ dealId, onClose }: { dealId: string | null; onClose: () => void }) {
  const [lines, setLines] = useState<Line[]>(history_);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { history_ = lines; end.current?.scrollIntoView({ block: "end" }); }, [lines, busy]);
  const ask = async (text: string) => {
    const t = text.trim(); if (!t || busy) return;
    const next = [...lines, { role: "user" as const, text: t }];
    setLines(next); setQ(""); setBusy(true); setErr(null);
    try { const r = await custApi<{ answer: string }>("/me/assistant", { body: { messages: next, dealId } }); setLines([...next, { role: "model", text: r.answer }]); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const starters = dealId ? ["Explain this record in simple words", "Why is the amount less than the gold value?", "What does each OTP I gave mean?"] : ["What is HUID?", "What is the difference between 22K and 18K?", "Explain my last record"];
  return <div className="noprint" style={{ position: "fixed", inset: "auto 0 0 0", top: "12vh", zIndex: 30, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
    <div className="card" style={{ width: "100%", maxWidth: 520, display: "flex", flexDirection: "column", borderRadius: "18px 18px 0 0", padding: 0, pointerEvents: "auto", boxShadow: "0 -8px 30px rgba(0,0,0,.25)" }}>
      <div className="between" style={{ padding: "12px 14px", borderBottom: "1px solid var(--line)" }}>
        <div><b>Kasauti assistant</b><div className="tiny muted">Answers from your own records. It can be wrong.</div></div>
        <button className="btn sm ghost" aria-label="Close" onClick={onClose}><IconX size={16} /></button>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "grid", gap: 8, alignContent: "start" }}>
        {!lines.length && <div className="stack">
          <div className="small">Ask in Hindi or English about gold, hallmark (HUID), purity tests, your bill or your gold loan.</div>
          <div className="chips">{starters.map(s => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}</div>
        </div>}
        {lines.map((l, i) => <div key={i} className="small" style={{ justifySelf: l.role === "user" ? "end" : "start", maxWidth: "85%", whiteSpace: "pre-wrap", padding: "8px 11px", borderRadius: 12, background: l.role === "user" ? "var(--maroon)" : "#F4EDE2", color: l.role === "user" ? "#fff" : "inherit" }}>{l.role === "model" ? <Rich text={l.text} /> : l.text}</div>)}
        {busy && <div className="small muted">Thinking...</div>}
        {err && <div className="err">{err}</div>}
        <div ref={end} />
      </div>
      <div className="tiny muted" style={{ padding: "0 14px 6px" }}>For anything important, also ask another jeweller, a BIS hallmarking centre, or a family member you trust.</div>
      <div className="row" style={{ gap: 8, padding: "8px 14px 14px" }}>
        <input className="in" placeholder="Type your question" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter") ask(q); }} />
        <button className="btn sm" disabled={busy || !q.trim()} onClick={() => ask(q)}>Send</button>
      </div>
    </div>
  </div>;
}

/** The assistant writes a little markdown (**bold**, "* " lists): show it as bold text and bullets, not stars. */
function Rich({ text }: { text: string }) {
  const lines = text.replace(/^\s*[*-]\s+/gm, "• ").replace(/^#+\s*/gm, "");
  return <>{lines.split(/(\*\*[^*]+\*\*)/g).map((part, i) => /^\*\*[^*]+\*\*$/.test(part) ? <b key={i}>{part.slice(2, -2)}</b> : part.replace(/\*/g, ""))}</>;
}
