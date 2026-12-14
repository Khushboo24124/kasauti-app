// The deal desk: one screen, the steps in the agreed order. A step opens only when the one before it is done.
// Exchange / sale: ID and bill, rough estimate, photos, HUID, OTP 1, weight, size, purity test, (new item), payment, OTP 2, report.
// Gold loan: the same, with a video, the loan amount instead of a new item, and a release at the end.
import { useEffect, useState, type ReactNode } from "react";
import { Header, Field } from "../../components/layout";
import { Back, Checklist, Gallery, Msg, Pick, Timeline, VoiceNote } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { go } from "../../lib/router";
import { inr } from "../../lib/format";
import { demoClip, demoImage } from "../../lib/media";
import { GRADES, MODE_LABEL, STATUS_LABEL, statusBadge } from "../customers/labels";
import { ScaleStep } from "./ScaleStep";
import { Calc } from "./Calc";
import { OtpBox } from "./OtpBox";

function Step({ n, title, done, locked, children, note }: { n: number; title: string; done?: boolean; locked?: string | false; note?: string; children: ReactNode }) {
  return <div className="card stack" style={{ opacity: locked ? 0.6 : 1 }}>
    <div className="row" style={{ justifyContent: "space-between" }}>
      <h3 style={{ margin: 0 }}>{n}. {title}</h3>
      {done ? <span className="badge green">Done</span> : locked ? <span className="badge">Locked</span> : note ? <span className="badge warn">{note}</span> : null}
    </div>
    {locked ? <div className="small muted">{locked}</div> : children}
  </div>;
}

export function DealDesk({ id }: { id: string }) {
  const { data: d, err, setData, reload } = useLoad(() => shopApi<any>(`/shop/deals/${id}`), [id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ at: string; text: string } | null>(null);
  // while an OTP waits, look for a co-pilot approval or pause every few seconds
  useEffect(() => { if (!d?.otpPurpose && !d?.paused) return; const t = setInterval(reload, 5000); return () => clearInterval(t); }, [d?.otpPurpose, d?.paused, reload]);
  if (err) return <><Header sub="Deal" /><div className="page"><div className="err">{err}</div></div></>;
  if (!d) return <><Header sub="Deal" /><div className="page muted">Loading...</div></>;

  const D = d.data;
  const call = async (at: string, path: string, body: unknown) => {
    setBusy(at); setMsg(null);
    try { setData(await shopApi(`/shop/deals/${id}${path}`, { body })); return true; }
    catch (e: any) { setMsg({ at, text: e.message }); return false; } finally { setBusy(null); }
  };
  const ev = (kind: string, dataUrl: string, extra: object = {}, simulate = false) => call(kind, "/evidence", { kind, dataUrl, simulate, ...extra });
  const Err = ({ at }: { at: string }) => msg?.at === at ? <Msg text={msg.text} bad /> : null;
  const Demo = ({ kind, label, extra, clip }: { kind: string; label: string; extra?: object; clip?: string }) =>
    d.isDemo ? <button className="btn sm ghost" disabled={!!busy || closed} onClick={() => ev(kind, clip ? demoClip(clip) : demoImage(label), extra, true)}>Demo: SIMULATED {label.toLowerCase()}</button> : null;

  const closed = ["closed", "released", "stopped"].includes(d.status);
  const approved = !!D.otp2At;
  const loan = d.mode === "pledge";
  const docs = d.mode !== "exchange";
  const ck = d.checklist;
  const lockedTill1 = !D.otp1At && "Opens after the customer approves the first OTP.";
  const testLock = lockedTill1 || (!D.weight?.grossMg && "Weigh the piece first (step 6).");
  const reportUrl = `${location.origin}/d/${d.id}?k=${d.viewKey}`;
  let n = 0;

  return <>
    <Header sub={MODE_LABEL[d.mode]} right={<Back onClick={() => go(`/customers/${d.customer.id}`)} label={d.customer.name} />} />
    <div className="page">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div><h2 className="serif" style={{ marginBottom: 2 }}>{d.customer.name} · {D.itemKind}</h2>
          <div className="tiny muted">Deal {d.id} · OTP by {d.otpChannel === "sms" ? "SMS" : "WhatsApp"} · {d.copilot ? `family co-pilot ${d.copilot.name}${D.copilotRelation ? ` (${D.copilotRelation})` : ""}` : "customer only"} · rates fixed at start: buy {inr(Number(D.rates.buy24) / 100)}/g, sell {inr(Number(D.rates.sell24) / 100)}/g (24K)</div></div>
        <span className={statusBadge(d.status, d.paused)}>{d.paused ? "Paused by co-pilot" : STATUS_LABEL[d.status]}</span>
      </div>
      {d.isDemo && <div className="demo-banner">Demo shop: buttons marked SIMULATED use sample readings, not real photos. They are labelled SIMULATED on the report.</div>}
      {D.simulated?.length > 0 && <div className="sim-banner">SIMULATED readings in this deal: {D.simulated.join(", ")}</div>}
      {D.blocked && <div className="err card">{D.blocked}</div>}
      {d.paused && <div className="err card">The family co-pilot paused this deal. Wait for them to resume it from their link, or stop the deal and return the piece.</div>}

      <Step n={++n} title={docs ? "ID and old bill (required)" : "ID and old bill (optional for exchange)"} done={(!docs || !!d.customer.idDoc) && (!docs || !!D.bill)}>
        <div className="small">ID: {d.customer.idDoc ? `${d.customer.idDoc.type.toUpperCase()} ending ${d.customer.idDoc.last4}` : <>not on file. <a href={`/customers/${d.customer.id}`} onClick={e => { e.preventDefault(); go(`/customers/${d.customer.id}`); }}>Add it on the profile</a>.</>}</div>
        {D.bill ? <div className="small">Bill: {D.bill.shop ?? "shop not read"} · {D.bill.date ?? "date ?"} · claims {D.bill.karat ?? "karat not read"} · {D.bill.item ?? ""} {D.bill.weightG ? `${D.bill.weightG} g` : ""} <span className="tiny muted">({D.bill.source})</span></div> : <div className="small muted">No bill read yet.</div>}
        <div className="row wrap" style={{ gap: 8 }}><Pick label="Photo of old bill" disabled={!!busy || approved} onData={u => ev("bill", u)} /><Demo kind="bill" label="Bill reading" /></div>
        <Err at="bill" />
      </Step>

      <Step n={++n} title="Rough estimate" done={!!D.estimate} note="Before testing">
        {D.estimate ? <div className="small"><b>{inr(D.estimate.low)} to {inr(D.estimate.high)}</b> if the purity is {D.estimate.lowPct}% to {D.estimate.highPct}% <div className="tiny muted">Based on {D.estimate.basis}. Not verified: the real figure comes only after the purity test.</div></div>
          : <div className="small muted">Shown once the bill's karat and a weight are read. Without a bill there is no estimate; go straight to testing.</div>}
      </Step>

      <Step n={++n} title={loan ? "Photos and video of the piece (required)" : "Photos of the piece"} done={(D.photos ?? 0) >= 2 && (!loan || D.video)}>
        <div className="small">{D.photos ?? 0} photo(s){loan ? ` · video ${D.video ? "recorded" : "needed"}` : D.video ? " · video recorded" : ""}</div>
        <div className="row wrap" style={{ gap: 8 }}>
          <Pick label="Add photo" disabled={!!busy || approved} onData={u => ev("photo", u)} /><Demo kind="photo" label="Piece photo" />
          <Pick label="Add video" accept="video/*" ghost disabled={!!busy || approved} onData={u => ev("video", u)} /><Demo kind="video" label="Video" clip="video/webm" />
        </div>
        <Err at="photo" /><Err at="video" />
        <Gallery files={d.files} only={["photo", "video"]} />
      </Step>

      <Step n={++n} title="HUID check (if the piece is hallmarked)" done={!!D.huid} note="If hallmarked">
        <div className="small muted">Check the HUID on the BIS CARE app, then upload the result screenshot. The HUID, purity, weight and date are read from it and compared with the piece.</div>
        {D.huid && <div className="small"><b>HUID {D.huid.huid}</b> · {D.huid.articleType} · {D.huid.purity} · {D.huid.grossWeightG} g · hallmarked {D.huid.hallmarkDate} by {D.huid.ahc}
          {D.huid.checks.map((c: any) => <div key={c.text} style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}>{c.text}</div>)}
          <div className="tiny muted">{D.huid.source}</div></div>}
        <div className="row wrap" style={{ gap: 8 }}><Pick label="BIS CARE screenshot" disabled={!!busy || approved} onData={u => ev("bis", u)} /><Demo kind="bis" label="BIS CARE reading" /></div>
        <Err at="bis" />
      </Step>

      <Step n={++n} title="First OTP: customer approves the details" done={!!D.otp1At}>
        {D.otp1At ? <div className="small">Approved by the {D.otp1By === "copilot" ? "family co-pilot" : "customer"}. The weighing and the purity test can start.</div> : <>
          <Checklist items={ck.otp1} />
          <OtpBox deal={d} purpose="otp1" ready={ck.otp1Ready && !d.paused} setData={setData} />
        </>}
      </Step>

      <Step n={++n} title="Weight from the scale photo" done={!!D.weight?.grossMg} locked={lockedTill1}>
        <div className="small muted">Photograph the weighing scale's display with the piece on it. The weight is read from the photo; it cannot be typed.</div>
        {D.weight?.grossMg && <div className="small"><b>{(Number(D.weight.grossMg) / 1000).toFixed(3)} g</b> gross <span className="tiny muted">({D.weight.weightSource})</span>{D.weight.lessMg && <> · less {(Number(D.weight.lessMg) / 1000).toFixed(3)} g stones / dirt <span className="tiny muted">({D.weight.lessSource})</span></>}</div>}
        <div className="row wrap" style={{ gap: 8 }}>
          <Pick label="Photo of scale display" disabled={!!busy || approved} onData={u => ev("weight", u)} /><Demo kind="weight" label="Weight reading" />
          <Pick label="Stones / dirt weight (if any)" ghost disabled={!!busy || approved || !D.weight} onData={u => ev("less", u)} /><Demo kind="less" label="Stones weight" />
        </div>
        <Err at="weight" /><Err at="less" />
        <Gallery files={d.files} only={["weight", "less"]} />
      </Step>

      <Step n={++n} title="Size on the Kasauti QR scale" done={!!(D.size?.mm?.length && D.size?.mm?.width && D.size?.mm?.height)} locked={lockedTill1}>
        <ScaleStep deal={d} locked={!!busy || approved} onDone={setData} />
        <Gallery files={d.files} only={["scale"]} />
      </Step>

      <Step n={++n} title="Purity test" done={!!D.test} locked={testLock}>
        <TestStep d={d} busy={!!busy || approved} ev={ev} call={call} Err={Err} Demo={Demo} />
      </Step>

      {d.mode === "exchange" && <Step n={++n} title="New jewellery" done={!!D.newItem} locked={lockedTill1}><NewItem d={d} call={call} Err={Err} locked={!!busy || approved} /></Step>}
      {loan && <Step n={++n} title="Loan amount" done={!!D.requestedPaise} locked={lockedTill1}><LoanAmount d={d} call={call} Err={Err} locked={!!busy || approved} /></Step>}
      {!loan && <Step n={++n} title="Payment mode" done={!!D.payment} locked={lockedTill1}>
        <div className="row wrap" style={{ gap: 6 }}>{[["cash", "Cash"], ["bank", "Bank transfer"], ["upi", "UPI"], ...(d.mode === "exchange" ? [["adjusted", "Adjusted in the bill"]] : [])].map(([k, l]) =>
          <button key={k} className={`chip${D.payment === k ? " on" : ""}`} disabled={!!busy || approved} onClick={() => call("payment", "/payment", { mode: k })}>{l}</button>)}</div>
        <Err at="payment" />
      </Step>}

      <Step n={++n} title="Final OTP: customer approves the result and calculation" done={approved} locked={lockedTill1}>
        {approved ? <div className="small">Approved by the {D.otp2By === "copilot" ? "family co-pilot" : "customer"}. The record is signed and cannot be changed.</div> : <>
          <Checklist items={ck.otp2} />
          <OtpBox deal={d} purpose="otp2" ready={ck.otp2Ready && !d.paused} setData={setData} />
        </>}
        <Calc r={d.result} />
      </Step>

      <Step n={++n} title="Handshake report" done={approved} locked={!approved && "Ready after the final OTP."}>
        <div className="small">The same signed record for the shop and the customer{d.copilot ? " and the family co-pilot" : ""}: every photo, reading, OTP and the calculation.</div>
        <div className="row wrap" style={{ gap: 8 }}>
          <a className="btn sm" href={reportUrl} target="_blank" rel="noreferrer">Open report</a>
          <a className="btn sm ghost" href={`https://wa.me/91${d.customer.phone}?text=${encodeURIComponent(`Your Kasauti report for the ${MODE_LABEL[d.mode].toLowerCase()}: ${reportUrl}`)}`} target="_blank" rel="noreferrer">Send to customer on WhatsApp</a>
          {d.copilot && <a className="btn sm ghost" href={`https://wa.me/91${d.copilot.phone}?text=${encodeURIComponent(`Final report for ${d.customer.name}'s ${MODE_LABEL[d.mode].toLowerCase()}: ${location.origin}/d/${d.id}?k=${d.copilotKey}`)}`} target="_blank" rel="noreferrer">Send to {d.copilot.name}</a>}
        </div>
        {loan && approved && <AfterLoan d={d} ev={ev} Err={Err} Demo={Demo} busy={!!busy} setData={setData} />}
        {!loan && d.status === "approved" && <div className="stack">
          <div className="small muted">Optional: photos of melting the piece, then close the deal. The piece is in Stock as "old gold to melt".</div>
          <div className="row wrap" style={{ gap: 8 }}><Pick label="Melting photo" ghost disabled={!!busy} onData={u => ev("melt", u)} /><Demo kind="melt" label="Melting photo" />
            <button className="btn sm" disabled={!!busy} onClick={() => call("close", "/close", {})}>Close deal</button></div>
          <Err at="melt" /><Err at="close" />
        </div>}
      </Step>

      {!approved && !closed && <div className="card stack">
        <div className="small muted">Customer does not agree, or wants the piece back? Stop the deal. The piece is returned and the record keeps why.</div>
        <StopDeal call={call} Err={Err} />
      </div>}
      {d.status === "stopped" && <div className="card err">This deal was stopped. The piece was returned to the customer.</div>}

      <div className="card stack"><h3 style={{ margin: 0 }}>All evidence</h3><Gallery files={[...d.files, ...d.customerFiles]} /></div>
      <div className="card stack"><h3 style={{ margin: 0 }}>Timeline</h3><Timeline events={d.events} /></div>
    </div>
  </>;
}

function TestStep({ d, busy, ev, call, Err, Demo }: any) {
  const D = d.data;
  const [method, setMethod] = useState<"lab" | "machine" | "self">(D.test?.method === "self" ? "self" : D.test?.measuredBy === "machine" ? "machine" : "lab");
  const [self, setSelf] = useState({ purityBp: "9160", technique: "touchstone" });
  const label: Record<string, string> = { lab: "Lab (report scanned)", machine: "Machine in the shop", self: "Jeweller's own test" };
  return <div className="stack">
    {D.test && <div className="small"><b>{(Number(D.test.purityBp) / 100).toFixed(2)}%</b> by {D.test.method === "self" ? `the jeweller's own test (${D.test.technique})` : D.test.method === "simulated" ? "SIMULATED reading" : `${D.test.measuredBy}${D.test.reportNo ? `, report ${D.test.reportNo}` : ""}${D.test.lab ? `, ${D.test.lab}` : ""}`}
      {D.test.note && <div className="tiny" style={{ color: "#8A5A00" }}>{D.test.note}</div>}</div>}
    <div className="seg">{(["lab", "machine", "self"] as const).map(m => <button key={m} className={method === m ? "on" : ""} onClick={() => setMethod(m)}>{label[m]}</button>)}</div>

    {method === "lab" && <>
      <div className="row wrap" style={{ gap: 6 }}>
        <button className={`chip${!D.sentOut ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { sentOut: false })}>Tested in the shop</button>
        <button className={`chip${D.sentOut && D.sentBy === "shop" ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { sentOut: true, sentBy: "shop" })}>Sent to a lab by the shop</button>
        <button className={`chip${D.sentOut && D.sentBy === "customer" ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { sentOut: true, sentBy: "customer" })}>Customer took it to a lab</button>
      </div>
      <div className="small muted">Scan the lab's report: purity, report number and lab name are read from it.</div>
      <div className="row wrap" style={{ gap: 8 }}><Pick label="Scan lab report" disabled={busy} onData={(u: string) => ev("report", u, { method: "lab" })} /><Demo kind="report" label="Lab report" extra={{ method: "lab" }} /></div>
      {D.sentOut && <>
        <div className="small muted">Piece back from the lab: weigh it again on a scale photo. It must match the weight before testing.</div>
        {D.afterCheck && <div className="small" style={{ color: D.afterCheck.ok ? "var(--fair)" : "var(--unfair)" }}>Back at {D.afterCheck.grams} g, {D.afterCheck.diffMg} g difference: {D.afterCheck.ok ? "same piece" : "does not match; check before going on"}</div>}
        <div className="row wrap" style={{ gap: 8 }}><Pick label="Weight after the test" ghost disabled={busy} onData={(u: string) => ev("after", u)} /><Demo kind="after" label="Weight after test" /></div>
      </>}
    </>}

    {method === "machine" && <>
      <div className="small muted">Photo of the machine's result screen (read automatically) and a short video of the test.</div>
      <div className="row wrap" style={{ gap: 8 }}>
        <Pick label="Photo of machine result" disabled={busy} onData={(u: string) => ev("report", u, { method: "machine" })} /><Demo kind="report" label="Machine reading" extra={{ method: "machine" }} />
        <Pick label="Video of the test" accept="video/*" ghost disabled={busy} onData={(u: string) => ev("machine_video", u)} /><Demo kind="machine_video" label="Machine video" clip="video/webm" />
      </div>
      {D.machineVideo && <div className="tiny" style={{ color: "var(--fair)" }}>Machine video recorded</div>}
    </>}

    {method === "self" && <>
      <div className="small muted">Photos all through the test (stone, acid, melting), then a voice note of your judgement. This is a surface test (about ±2%): the report says so.</div>
      <div className="small">{D.selfPhotos ?? 0} test photo(s) · voice note {D.voice ? "recorded" : "needed"}</div>
      <div className="row wrap" style={{ gap: 8 }}><Pick label="Test photo" disabled={busy} onData={(u: string) => ev("test_photo", u)} /><Demo kind="test_photo" label="Test photo" /></div>
      <VoiceNote disabled={busy} onData={u => ev("voice", u)} />
      <div className="grid2">
        <Field label="Your judgement"><select className="in" value={self.purityBp} onChange={e => setSelf({ ...self, purityBp: e.target.value })}>{GRADES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="How you tested"><select className="in" value={self.technique} onChange={e => setSelf({ ...self, technique: e.target.value })}><option value="touchstone">Touchstone</option><option value="acid">Acid</option><option value="melt">Melting</option></select></Field>
      </div>
      <button className="btn" disabled={busy} onClick={() => call("self", "/self-test", self)}>Record my test result</button>
      <Err at="self" />
    </>}
    <Err at="report" /><Err at="after" /><Err at="machine_video" /><Err at="test_photo" /><Err at="voice" /><Err at="sent" />
    <Gallery files={d.files} only={["report", "machine_video", "test_photo", "voice", "after"]} />
  </div>;
}

function NewItem({ d, call, Err, locked }: any) {
  const N = d.data.newItem;
  const [f, setF] = useState({ name: N?.name ?? "", netG: N ? (Number(N.netMg) / 1000).toFixed(3) : "", purityBp: N?.purityBp ?? "9160", makingPct: N ? (Number(N.makingBp) / 100).toFixed(2) : "12", huid: N?.huid ?? "" });
  return <div className="stack">
    <div className="small muted">The new jewellery from your stock, at today's selling rate, with making and 3% GST.</div>
    <div className="grid3">
      <Field label="Item"><input className="in" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Net weight (g)"><input className="in" inputMode="decimal" value={f.netG} onChange={e => setF({ ...f, netG: e.target.value })} /></Field>
      <Field label="Purity"><select className="in" value={f.purityBp} onChange={e => setF({ ...f, purityBp: e.target.value })}>{GRADES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      <Field label="Making (%)"><input className="in" inputMode="decimal" value={f.makingPct} onChange={e => setF({ ...f, makingPct: e.target.value })} /></Field>
      <Field label="HUID (if hallmarked)"><input className="in" value={f.huid} onChange={e => setF({ ...f, huid: e.target.value.toUpperCase() })} /></Field>
    </div>
    <button className="btn" disabled={locked} onClick={() => call("new", "/new-item", f)}>{N ? "Update new item" : "Add new item"}</button>
    <Err at="new" />
  </div>;
}

function LoanAmount({ d, call, Err, locked }: any) {
  const [amt, setAmt] = useState(d.data.requestedPaise ? (Number(d.data.requestedPaise) / 100).toFixed(2) : "");
  return <div className="stack">
    <div className="small muted">The shop lends up to its loan-to-value limit of the tested gold value (Settings). Leave empty for the full amount, or enter a smaller amount the customer wants. Term: {d.data.loanMonths} months.</div>
    <div className="row" style={{ gap: 8 }}><input className="in" inputMode="decimal" placeholder="Full amount" value={amt} onChange={e => setAmt(e.target.value)} />
      <button className="btn" disabled={locked} onClick={() => call("amt", "/loan-amount", { amount: amt })}>Save</button></div>
    <Err at="amt" />
  </div>;
}

function AfterLoan({ d, ev, Err, Demo, busy, setData }: any) {
  const D = d.data;
  const { data: loans } = useLoad(() => shopApi<any[]>("/shop/loans"), [d.status]);
  const loan = loans?.find(l => l.dealId === d.id);
  return <div className="stack">
    {loan && <div className="small">Loan {inr(loan.principal)} · now owes <b>{inr(loan.owed.total)}</b> · <a href={`/loans/${loan.id}`} onClick={e => { e.preventDefault(); go(`/loans/${loan.id}`); }}>payments and loan record</a></div>}
    {d.status === "pledged" && <>
      <h3 style={{ margin: "6px 0 0" }}>Release the piece</h3>
      <div className="small muted">When the loan is fully paid: weigh the piece (must match the pledge), take a photo, then the customer confirms with an OTP.</div>
      {D.releaseCheck && <div className="small" style={{ color: D.releaseCheck.ok ? "var(--fair)" : "var(--unfair)" }}>Weighed at release {D.releaseCheck.grams} g, {D.releaseCheck.diffMg} g difference: {D.releaseCheck.ok ? "matches the pledge" : "does not match the pledge"}</div>}
      <div className="row wrap" style={{ gap: 8 }}>
        <Pick label="Weight at release" disabled={busy} onData={(u: string) => ev("release_weight", u)} /><Demo kind="release_weight" label="Weight at release" />
        <Pick label="Photo at release" ghost disabled={busy} onData={(u: string) => ev("release_photo", u)} /><Demo kind="release_photo" label="Release photo" />
      </div>
      <Err at="release_weight" /><Err at="release_photo" />
      <OtpBox deal={d} purpose="release" ready={!!D.releaseCheck?.ok && (D.releasePhotos ?? 0) > 0} setData={setData} />
    </>}
    {d.status === "released" && <div className="small" style={{ color: "var(--fair)" }}>Released to the customer.</div>}
  </div>;
}

function StopDeal({ call, Err }: any) {
  const [reason, setReason] = useState("");
  return <><div className="row" style={{ gap: 8 }}><input className="in" placeholder="Why (customer disagreed with the test, wants it back...)" value={reason} onChange={e => setReason(e.target.value)} />
    <button className="btn ghost" onClick={() => reason.trim() && confirm("Stop this deal and return the piece?") && call("stop", "/stop", { reason })}>Stop deal</button></div><Err at="stop" /></>;
}
