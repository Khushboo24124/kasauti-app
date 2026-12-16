// The handshake report: the same record for the shop, the customer and the family co-pilot.
// The co-pilot's link can also pause, resume and approve while an OTP is waiting.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { shareReceipt } from "../../lib/receipt";
import QRCode from "qrcode";
import { Header } from "../../components/layout";
import { Checklist, Gallery, Msg, Timeline } from "../../components/ui";
import { api } from "../../lib/api";
import { inr, when } from "../../lib/format";
import { Calc } from "../deals/Calc";
import { MODE_LABEL, STATUS_LABEL, statusBadge } from "../customers/labels";

/** How a purity result was found, in plain words. */
const howTested = (t: any) => {
  const sim = t.method === "simulated" ? "SIMULATED " : "";
  if (t.measuredBy === "hallmark") return `${sim}BIS hallmark record (HUID ${t.huid}, ${t.hallmarkPurity ?? ""})`;
  if (t.method === "self" || t.measuredBy === "self") return `${sim}the jeweller's own test (${t.technique}), spoken verdict recorded`;
  if (t.method === "simulated") return `SIMULATED ${t.measuredBy} reading`;
  return t.measuredBy;
};

/** The jeweller's spoken verdict: what was heard, and the recording itself, for the customer to keep. */
function VoiceVerdict({ t, files }: { t: any; files: any[] }) {
  const f = files.find((x: any) => x.id === t.voiceFileId);
  return <div className="stack" style={{ gap: 4, margin: "4px 0" }}>
    <div className="tiny">Jeweller's voice verdict: <i>"{t.transcript}"</i></div>
    {f && <audio src={f.url} controls preload="none" style={{ width: "100%", maxWidth: 360 }} />}
  </div>;
}
const STEP_NAME: Record<string, string> = { pieces: "the list of jewellery", bill: "old bill and HUID", weight: "weight", photos: "photos", mat: "size on the mat", test: "purity test", deal: "new jewellery, loan amount and payment" };

/** cust: the customer app shows the same record, loaded with the customer's sign-in, with its own panels on top. */
export type CustView = { load: () => Promise<any>; top?: (r: any, reload: () => void) => ReactNode; newSince?: string | null };

export function Report({ id, cust }: { id: string; cust?: CustView }) {
  const k = new URLSearchParams(location.search).get("k") ?? "";
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const qrRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (r && qrRef.current && !cust) QRCode.toCanvas(qrRef.current, location.href, { margin: 0, width: 120 }); }, [r]);
  const load = () => (cust ? cust.load() : api<any>(`/deals/${id}?k=${encodeURIComponent(k)}`)).then(setR, e => setErr(e.status === 404 ? (cust ? "This record was not found for your mobile number." : "This link is not valid.") : e.message));
  useEffect(() => { load(); const t = setInterval(load, cust ? 5000 : 10000); return () => clearInterval(t); }, [id]); // eslint-disable-line
  const act = async (action: string) => {
    setMsg(null);
    try { await api(`/deals/${id}/copilot`, { body: { k, action, note } }); setNote(""); setMsg({ text: action === "approve" ? "Approved" : action === "pause" ? "Paused: the shop cannot go on until you resume." : "Resumed" }); load(); }
    catch (e: any) { setMsg({ text: e.message, bad: true }); }
  };
  if (err) return cust ? <div className="err">{err}</div> : <div className="app"><Header sub="Kasauti report" /><div className="page"><div className="err">{err}</div></div></div>;
  if (!r) return cust ? <div className="muted">Loading...</div> : <div className="app"><Header sub="Kasauti report" /><div className="page muted">Loading...</div></div>;
  const D = r.data;
  const sim = D.simulated?.length > 0;
  const waiting = ["otp1", "result", "otp2", "melt", "unlock"].includes(r.otpPurpose);
  const done = ["approved", "closed", "pledged", "released"].includes(r.status);
  const body = <>
      {(r.shop.isDemo || sim) && <div className="sim-banner">{r.shop.isDemo ? "Demo shop. " : ""}{sim ? `SIMULATED readings: ${D.simulated.join(", ")}. This is a demo record, not a real result.` : ""}</div>}
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div><h2 className="serif" style={{ marginBottom: 2 }}>{MODE_LABEL[r.mode]} · {(D.articles ?? []).length} piece{(D.articles ?? []).length === 1 ? "" : "s"}</h2>
          <div className="small muted">{r.shop.name}, {r.shop.city}{r.shop.gstin ? ` · GSTIN ${r.shop.gstin}` : ""}{r.shop.bisReg ? ` · BIS reg ${r.shop.bisReg}` : ""}</div>
          <div className="small muted">Customer {r.customer.name} ({r.customer.phone}){r.customer.idDoc ? ` · ${r.customer.idDoc.type.toUpperCase()} ending ${r.customer.idDoc.last4}` : " · ID not provided, age not checked"}{r.copilot ? ` · family co-pilot ${r.copilot.name}` : ""}</div>
          <div className="tiny muted">Record {r.id} · started {when(r.createdAt)}</div></div>
        <span className={statusBadge(r.status, r.paused)}>{r.paused ? "Paused by co-pilot" : STATUS_LABEL[r.status]}</span>
      </div>
      {cust?.top?.(r, load)}
      {r.signed && <div className={r.verified ? "badge green" : "badge red"} style={{ alignSelf: "flex-start" }}>{r.verified ? "Signed record: unchanged since the final OTP" : "Signature does not match: this record was changed"}</div>}

      {r.role === "copilot" && !["closed", "released", "stopped"].includes(r.status) && <div className="card stack" style={{ borderColor: "var(--gold)" }}>
        <h3 style={{ margin: 0 }}>You are the family co-pilot</h3>
        <div className="small">{r.paused ? "You paused this deal. Resume it when you are satisfied." : waiting ? `The shop is waiting for ${r.otpPurpose === "otp1" ? "the consent to test" : r.otpPurpose === "result" ? "acceptance of the purity result" : r.otpPurpose === "unlock" ? "permission to change a locked step" : r.otpPurpose === "melt" ? "the consent to melt (melting cannot be undone)" : "the final consent (result and calculation)"}. Check the details below.` : done ? "This deal is approved." : "Nothing is waiting for approval right now. You can still pause the deal."}</div>
        <input className="in" placeholder="Note to the shop (optional)" value={note} onChange={e => setNote(e.target.value)} />
        <div className="row wrap" style={{ gap: 8 }}>
          {r.paused ? <button className="btn" onClick={() => act("resume")}>Resume</button> : <button className="btn ghost" onClick={() => act("pause")}>Pause the deal</button>}
          {waiting && !r.paused && <button className="btn green" onClick={() => act("approve")}>Approve {r.otpPurpose === "otp1" ? "testing" : r.otpPurpose === "result" ? "the result" : r.otpPurpose === "unlock" ? "the change" : r.otpPurpose === "melt" ? "melting" : "final result"}</button>}
        </div>
        {msg && <Msg text={msg.text} bad={msg.bad} />}
      </div>}

      <div className="card stack">
        <h3 style={{ margin: 0 }}>What was recorded</h3>
        {(D.articles ?? []).map((a: any) => <div key={a.id} className="stack" style={{ gap: 2, borderBottom: "1px dashed #E5D9C3", paddingBottom: 6 }}>
          <b className="small">{a.label}</b>
          {a.bill && <div className="small">Old bill: {a.bill.shop ?? "?"} · {a.bill.date ?? "?"} · claims {a.bill.karat ?? "?"} <span className="tiny muted">({a.bill.source})</span></div>}
          {a.huid && <div className="small">HUID {a.huid.huid}: {a.huid.purity}, {a.huid.grossWeightG} g, hallmarked {a.huid.hallmarkDate} {a.huid.checks.map((c: any) => <span key={c.text} style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}> · {c.text}</span>)} <span className="tiny muted">({a.huid.source})</span></div>}
          {a.weight?.grossMg && <div className="small">Weight {(Number(a.weight.grossMg) / 1000).toFixed(3)} g{a.weight.lessMg ? `, less ${(Number(a.weight.lessMg) / 1000).toFixed(3)} g stones / dirt` : ""} <span className="tiny muted">({a.weight.weightSource})</span></div>}
          {a.size?.mm && <div className="small">Size on the Kasauti mat: {Object.entries(a.size.mm).map(([k, v]) => `${k} ${v} mm`).join(", ")}</div>}
          {a.test && <div className="small">Purity {(Number(a.test.purityBp) / 100).toFixed(2)}% by {howTested(a.test)}{a.test.reportNo ? `, report ${a.test.reportNo}` : ""}{a.test.lab ? `, ${a.test.lab}` : ""}{a.test.sampleType ? `, sample ${a.test.sampleType}` : ""}
            {a.test.transcript && <VoiceVerdict t={a.test} files={r.files} />}
            {a.test.note && <div className="tiny" style={{ color: "#8A5A00" }}>{a.test.note}</div>}
            {a.test.checks?.map((c: any) => <div key={c.text} className="tiny" style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}>{c.text}</div>)}</div>}
          {(a.tests ?? []).filter((t: any) => t.id !== a.test?.id).map((t: any) => <div key={t.id} className="tiny muted">Other check, not used for the bill: {(Number(t.purityBp) / 100).toFixed(2)}% by {howTested(t)}{t.lab ? `, ${t.lab}` : ""}{t.transcript ? ` (voice verdict: "${t.transcript}")` : ""}</div>)}
          {a.test?.afterCheck && <div className="small">Weighed again after the lab: {a.test.afterCheck.grams} g ({a.test.afterCheck.diffMg} g difference){a.test.afterCheck.ok ? "" : ": did not match"}</div>}
          {a.afterCheck && <div className="small">Weighed again after the lab: {a.afterCheck.grams} g ({a.afterCheck.diffMg} g difference){a.afterCheck.ok ? "" : ": did not match"}</div>}
        </div>)}
        {[
          ...(D.otp1At ? [{ at: D.otp1At, t: `Consent to test by the ${D.otp1By === "copilot" ? "family co-pilot" : "customer (OTP)"}` }] : []),
          ...(D.unlocks ?? []).map((u: any) => ({ at: u.at, t: `Customer allowed a change to ${STEP_NAME[u.step] ?? u.step} (${u.by === "copilot" ? "family co-pilot" : "OTP"})` })),
          ...(D.resultAt ? [{ at: D.resultAt, t: `Purity result accepted by the ${D.resultBy === "copilot" ? "family co-pilot" : "customer (OTP)"}` }] : []),
          ...(D.otp2At ? [{ at: D.otp2At, t: `Final consent by the ${D.otp2By === "copilot" ? "family co-pilot" : "customer (OTP)"}` }] : []),
        ].sort((x, y) => String(x.at).localeCompare(String(y.at))).map((c, k) => <div key={k} className="small">{c.t}, {when(c.at)}</div>)}
        {(D.meltConsents ?? []).map((m: any, i: number) => <div key={i} className="small">Consent to melt {m.articleIds.map((x: string) => D.articles.find((a: any) => a.id === x)?.label ?? x).join(", ")} {when(m.at)} by the {m.by === "copilot" ? "family co-pilot" : "customer (OTP)"}</div>)}
        {r.loan && <div className="small">Loan {r.loan.status}, due {new Date(r.loan.dueAt).toLocaleDateString("en-IN")}</div>}
      </div>
      {!r.result && <div className="card stack"><h3 style={{ margin: 0 }}>Steps so far</h3><Checklist items={[...r.checklist.otp1, ...r.checklist.result, ...r.checklist.otp2]} /></div>}
      {r.result && <><h3 style={{ margin: "6px 0 0" }}>Calculation</h3><Calc r={r.result} /></>}
      <div className="card stack"><h3 style={{ margin: 0 }}>Photos and documents</h3><Gallery files={r.files} newSince={cust ? cust.newSince : undefined} /></div>
      <div className="card stack"><h3 style={{ margin: 0 }}>Timeline</h3><Timeline events={r.events} newSince={cust ? cust.newSince : undefined} /></div>
      {!cust && <div className="card row" style={{ gap: 14, alignItems: "center" }}>
        <canvas ref={qrRef} style={{ width: 120, height: 120 }} />
        <div className="small">Scan to open this record and check it is unchanged. The signature above is checked by the server every time the record is opened.</div>
      </div>}
      <div className="row wrap noprint" style={{ gap: 8 }}>
        {r.result && <button className="btn ghost" onClick={() => shareReceipt(r, cust ? `${location.origin}/me/r/${r.id}` : location.href)}>Save or share receipt image</button>}
        <button className="btn ghost" onClick={() => print()}>Print or save as PDF</button>
      </div>
  </>;
  return cust ? body : <div className="app wide"><Header sub="Kasauti handshake report" /><div className="page">{body}</div></div>;
}
