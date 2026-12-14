// The handshake report: the same record for the shop, the customer and the family co-pilot.
// The co-pilot's link can also pause, resume and approve while an OTP is waiting.
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Header } from "../../components/layout";
import { Checklist, Gallery, Msg, Timeline } from "../../components/ui";
import { api } from "../../lib/api";
import { inr, when } from "../../lib/format";
import { Calc } from "../deals/Calc";
import { MODE_LABEL, STATUS_LABEL, statusBadge } from "../customers/labels";

export function Report({ id }: { id: string }) {
  const k = new URLSearchParams(location.search).get("k") ?? "";
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const qrRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (r && qrRef.current) QRCode.toCanvas(qrRef.current, location.href, { margin: 0, width: 120 }); }, [r]);
  const load = () => api<any>(`/deals/${id}?k=${encodeURIComponent(k)}`).then(setR, e => setErr(e.status === 404 ? "This link is not valid." : e.message));
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [id]); // eslint-disable-line
  const act = async (action: string) => {
    setMsg(null);
    try { await api(`/deals/${id}/copilot`, { body: { k, action, note } }); setNote(""); setMsg({ text: action === "approve" ? "Approved" : action === "pause" ? "Paused: the shop cannot go on until you resume." : "Resumed" }); load(); }
    catch (e: any) { setMsg({ text: e.message, bad: true }); }
  };
  if (err) return <div className="app"><Header sub="Kasauti report" /><div className="page"><div className="err">{err}</div></div></div>;
  if (!r) return <div className="app"><Header sub="Kasauti report" /><div className="page muted">Loading...</div></div>;
  const D = r.data;
  const sim = D.simulated?.length > 0;
  const waiting = r.otpPurpose === "otp1" || r.otpPurpose === "otp2";
  const done = ["approved", "closed", "pledged", "released"].includes(r.status);
  return <div className="app wide">
    <Header sub="Kasauti handshake report" />
    <div className="page">
      {(r.shop.isDemo || sim) && <div className="sim-banner">{r.shop.isDemo ? "Demo shop. " : ""}{sim ? `SIMULATED readings: ${D.simulated.join(", ")}. This is a demo record, not a real result.` : ""}</div>}
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div><h2 className="serif" style={{ marginBottom: 2 }}>{MODE_LABEL[r.mode]} · {D.itemKind}</h2>
          <div className="small muted">{r.shop.name}, {r.shop.city}{r.shop.gstin ? ` · GSTIN ${r.shop.gstin}` : ""}{r.shop.bisReg ? ` · BIS reg ${r.shop.bisReg}` : ""}</div>
          <div className="small muted">Customer {r.customer.name} ({r.customer.phone}){r.customer.idDoc ? ` · ${r.customer.idDoc.type.toUpperCase()} ending ${r.customer.idDoc.last4}` : ""}{r.copilot ? ` · family co-pilot ${r.copilot.name}` : ""}</div>
          <div className="tiny muted">Record {r.id} · started {when(r.createdAt)}</div></div>
        <span className={statusBadge(r.status, r.paused)}>{r.paused ? "Paused by co-pilot" : STATUS_LABEL[r.status]}</span>
      </div>
      {r.signed && <div className={r.verified ? "badge green" : "badge red"} style={{ alignSelf: "flex-start" }}>{r.verified ? "Signed record: unchanged since the final OTP" : "Signature does not match: this record was changed"}</div>}

      {r.role === "copilot" && !["closed", "released", "stopped"].includes(r.status) && <div className="card stack" style={{ borderColor: "var(--gold)" }}>
        <h3 style={{ margin: 0 }}>You are the family co-pilot</h3>
        <div className="small">{r.paused ? "You paused this deal. Resume it when you are satisfied." : waiting ? `The shop is waiting for the ${r.otpPurpose === "otp1" ? "first approval (before the purity test)" : "final approval (result and calculation)"}. Check the details below.` : done ? "This deal is approved." : "Nothing is waiting for approval right now. You can still pause the deal."}</div>
        <input className="in" placeholder="Note to the shop (optional)" value={note} onChange={e => setNote(e.target.value)} />
        <div className="row wrap" style={{ gap: 8 }}>
          {r.paused ? <button className="btn" onClick={() => act("resume")}>Resume</button> : <button className="btn ghost" onClick={() => act("pause")}>Pause the deal</button>}
          {waiting && !r.paused && <button className="btn green" onClick={() => act("approve")}>Approve {r.otpPurpose === "otp1" ? "first step" : "final result"}</button>}
        </div>
        {msg && <Msg text={msg.text} bad={msg.bad} />}
      </div>}

      <div className="card stack">
        <h3 style={{ margin: 0 }}>What was recorded</h3>
        {D.bill && <div className="small">Old bill: {D.bill.shop ?? "?"} · {D.bill.date ?? "?"} · claims {D.bill.karat ?? "?"} <span className="tiny muted">({D.bill.source})</span></div>}
        {D.estimate && <div className="small">Rough estimate before testing: {inr(D.estimate.low)} to {inr(D.estimate.high)} <span className="tiny muted">(unverified)</span></div>}
        {D.huid && <div className="small">HUID {D.huid.huid}: {D.huid.purity}, {D.huid.grossWeightG} g, hallmarked {D.huid.hallmarkDate} {D.huid.checks.map((c: any) => <span key={c.text} style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}> · {c.text}</span>)} <span className="tiny muted">({D.huid.source})</span></div>}
        {D.weight && <div className="small">Weight {(Number(D.weight.grossMg) / 1000).toFixed(3)} g{D.weight.lessMg ? `, less ${(Number(D.weight.lessMg) / 1000).toFixed(3)} g stones / dirt` : ""} <span className="tiny muted">({D.weight.weightSource})</span></div>}
        {D.size && <div className="small">Size on the Kasauti QR scale: {Object.entries(D.size.mm).map(([a, b]) => `${a} ${b} mm`).join(", ")}</div>}
        {D.test && <div className="small">Purity {(Number(D.test.purityBp) / 100).toFixed(2)}% by {D.test.method === "self" ? `the jeweller's own test (${D.test.technique})` : D.test.method === "simulated" ? "SIMULATED reading" : D.test.measuredBy}{D.test.reportNo ? `, report ${D.test.reportNo}` : ""}{D.test.lab ? `, ${D.test.lab}` : ""}{D.test.note && <div className="tiny" style={{ color: "#8A5A00" }}>{D.test.note}</div>}</div>}
        {D.afterCheck && <div className="small">Weighed again after the lab: {D.afterCheck.grams} g ({D.afterCheck.diffMg} g difference){D.afterCheck.ok ? "" : ": did not match"}</div>}
        {D.otp1At && <div className="small">First approval {when(D.otp1At)} by the {D.otp1By === "copilot" ? "family co-pilot" : "customer (OTP)"}</div>}
        {D.otp2At && <div className="small">Final approval {when(D.otp2At)} by the {D.otp2By === "copilot" ? "family co-pilot" : "customer (OTP)"}</div>}
        {r.loan && <div className="small">Loan {r.loan.status}, due {new Date(r.loan.dueAt).toLocaleDateString("en-IN")}</div>}
      </div>
      {!r.result && <div className="card stack"><h3 style={{ margin: 0 }}>Steps so far</h3><Checklist items={[...r.checklist.otp1, ...r.checklist.otp2]} /></div>}
      {r.result && <><h3 style={{ margin: "6px 0 0" }}>Calculation</h3><Calc r={r.result} /></>}
      <div className="card stack"><h3 style={{ margin: 0 }}>Photos and documents</h3><Gallery files={r.files} /></div>
      <div className="card stack"><h3 style={{ margin: 0 }}>Timeline</h3><Timeline events={r.events} /></div>
      <div className="card row" style={{ gap: 14, alignItems: "center" }}>
        <canvas ref={qrRef} style={{ width: 120, height: 120 }} />
        <div className="small">Scan to open this record and check it is unchanged. The signature above is checked by the server every time the record is opened.</div>
      </div>
      <button className="btn ghost noprint" onClick={() => print()}>Print or save as PDF</button>
    </div>
  </div>;
}
