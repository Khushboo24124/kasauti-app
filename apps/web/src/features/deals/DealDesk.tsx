// The deal desk. A deal holds one or more pieces of jewellery; each piece has its own steps, shown one piece at a time.
// Order: customer ID, then for each piece photos / bill / HUID, consent to test (OTP), then for each piece weight,
// size on the mat and purity test (consent to melt only if melting happens), new jewellery or loan amount, payment,
// final consent (OTP) and the handshake report. Any upload can be removed until the final consent.
import { useEffect, useState, type ReactNode } from "react";
import { Header, Field } from "../../components/layout";
import { Back, Checklist, Gallery, Msg, Pick, Timeline, VoiceNote, type FileRef } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { go } from "../../lib/router";
import { demoClip, demoImage } from "../../lib/media";
import { GRADES, KINDS, MODE_LABEL, STATUS_LABEL, statusBadge } from "../customers/labels";
import { ScaleStep } from "./ScaleStep";
import { Calc } from "./Calc";
import { OtpBox } from "./OtpBox";
import { inr } from "../../lib/format";

function Step({ n, title, done, locked, children, note }: { n: number | string; title: string; done?: boolean; locked?: string | false; note?: string; children: ReactNode }) {
  return <div className="card stack" style={{ opacity: locked ? 0.6 : 1 }}>
    <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
      <h3 style={{ margin: 0 }}>{n}. {title}</h3>
      {done ? <span className="badge green">Done</span> : locked ? <span className="badge">Locked</span> : note ? <span className="badge warn">{note}</span> : null}
    </div>
    {locked ? <div className="small muted">{locked}</div> : children}
  </div>;
}
function Sub({ title, done, locked, note, children }: { title: string; done?: boolean; locked?: string | false; note?: string; children: ReactNode }) {
  return <div className="stack" style={{ borderTop: "1px solid #EFE6D6", paddingTop: 10, opacity: locked ? 0.6 : 1 }}>
    <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
      <b>{title}</b>
      {done ? <span className="badge green">Done</span> : locked ? <span className="badge">Locked</span> : note ? <span className="badge warn">{note}</span> : null}
    </div>
    {locked ? <div className="small muted">{locked}</div> : children}
  </div>;
}

export function DealDesk({ id }: { id: string }) {
  const { data: d, err, setData, reload } = useLoad(() => shopApi<any>(`/shop/deals/${id}`), [id]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ at: string; text: string } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [newKind, setNewKind] = useState("ring");
  // while an OTP waits, look for a co-pilot approval or pause every few seconds
  useEffect(() => { if (!d?.otpPurpose && !d?.paused) return; const t = setInterval(reload, 5000); return () => clearInterval(t); }, [d?.otpPurpose, d?.paused, reload]);
  if (err) return <><Header sub="Deal" /><div className="page"><div className="err">{err}</div></div></>;
  if (!d) return <><Header sub="Deal" /><div className="page muted">Loading...</div></>;

  const D = d.data;
  const arts: any[] = D.articles;
  const a = arts.find(x => x.id === sel) ?? arts[0];
  const call = async (at: string, path: string, body: unknown) => {
    setBusy(at); setMsg(null);
    try { setData(await shopApi(`/shop/deals/${id}${path}`, { body })); return true; }
    catch (e: any) { setMsg({ at, text: e.message }); return false; } finally { setBusy(null); }
  };
  const ev = (kind: string, dataUrl: string, extra: object = {}, simulate = false, art = a) => call(kind, "/evidence", { kind, articleId: art.id, dataUrl, simulate, ...extra });
  const Err = ({ at }: { at: string }) => msg?.at === at ? <Msg text={msg.text} bad /> : null;
  const closed = ["closed", "released", "stopped"].includes(d.status);
  const approved = !!D.otp2At;
  const loan = d.mode === "pledge";
  const Demo = ({ kind, label, extra, clip }: { kind: string; label: string; extra?: object; clip?: string }) =>
    d.isDemo ? <button className="btn sm ghost" disabled={!!busy || closed} onClick={() => ev(kind, clip ? demoClip(clip) : demoImage(`${a.label}: ${label}`), extra, true)}>Demo: SIMULATED {label.toLowerCase()}</button> : null;
  const remove = (f: FileRef) => call("rm", `/files/${f.id}/remove`, { reason: "wrong upload" });
  const removable = (kinds: string[]) => !closed && (!approved || kinds.every(k => ["melt", "release_weight", "release_photo"].includes(k)));
  const G = ({ only }: { only: string[] }) => <Gallery files={d.files} only={only} article={a.id} onRemove={removable(only) ? remove : undefined} />;
  const ck = d.checklist;
  const lockedTill1 = !D.otp1At && "Opens after the customer's consent to test (OTP).";
  const reportUrl = `${location.origin}/d/${d.id}?k=${d.viewKey}`;
  const artDone = (x: any) => !!x.weight?.grossMg && !!x.size?.mm?.length && !!x.test;
  let n = 0;

  return <>
    <Header sub={MODE_LABEL[d.mode]} right={<Back onClick={() => go(`/customers/${d.customer.id}`)} label={d.customer.name} />} />
    <div className="page">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div><h2 className="serif" style={{ marginBottom: 2 }}>{d.customer.name} · {arts.length} piece{arts.length > 1 ? "s" : ""}</h2>
          <div className="tiny muted">Deal {d.id} · OTP by {d.otpChannel === "sms" ? "SMS" : "WhatsApp"} · {d.copilot ? `family co-pilot ${d.copilot.name}${D.copilotRelation ? ` (${D.copilotRelation})` : ""}` : "customer only"} · karat rates fixed when the deal started</div></div>
        <span className={statusBadge(d.status, d.paused)}>{d.paused ? "Paused by co-pilot" : STATUS_LABEL[d.status]}</span>
      </div>
      {d.isDemo && <div className="demo-banner">Demo shop: buttons marked SIMULATED use sample readings, not real photos. They are labelled SIMULATED on the report.</div>}
      {D.simulated?.length > 0 && <div className="sim-banner">SIMULATED readings in this deal: {D.simulated.join(", ")}</div>}
      {D.blocked && <div className="err card">{D.blocked}</div>}
      {d.paused && <div className="err card">The family co-pilot paused this deal. Wait for them to resume it from their link, or stop the deal and return the jewellery.</div>}
      <Err at="rm" />

      <Step n={++n} title="Customer ID (Aadhaar / PAN, optional)" done={!!d.customer.idDoc} note="Optional">
        <div className="small">{d.customer.idDoc ? `${d.customer.idDoc.type.toUpperCase()} ending ${d.customer.idDoc.last4}, born ${String(d.customer.idDoc.dob).slice(0, 10)}` : <>Not on file: age not checked. <a href={`/customers/${d.customer.id}`} onClick={e => { e.preventDefault(); go(`/customers/${d.customer.id}`); }}>Add it on the profile</a>.</>}</div>
      </Step>

      <Step n={++n} title="Jewellery in this deal" done={ck.otp1Ready && (!D.otp1At || arts.every(artDone))}>
        <div className="tabs">
          {arts.map(x => <button key={x.id} className={`chip${x.id === a.id ? " on" : ""}`} onClick={() => setSel(x.id)}>{x.label}{(D.otp1At ? artDone(x) : x.counts.photos >= 2) ? " · done" : ""}</button>)}
        </div>
        {!D.otp1At && !closed && <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
          <select className="in" style={{ maxWidth: 180 }} value={newKind} onChange={e => setNewKind(e.target.value)}>{KINDS.map(k => <option key={k}>{k}</option>)}</select>
          <button className="btn sm" disabled={!!busy} onClick={async () => { if (await call("add", "/articles", { kind: newKind })) setSel(null); }}>Add jewellery</button>
          {arts.length > 1 && <button className="btn sm ghost" disabled={!!busy} onClick={() => confirm(`Take ${a.label} out of this deal?`) && call("rmart", `/articles/${a.id}/remove`, {}).then(() => setSel(null))}>Take {a.label} out</button>}
          <span className="tiny muted">Each piece gets its own photos, weight, size and test.</span>
        </div>}
        <Err at="add" /><Err at="rmart" />

        <div className="card flat stack">
          <h3 style={{ margin: 0 }}>{a.label}{a.huid ? ` · HUID ${a.huid.huid}` : ""}</h3>

          <Sub title={loan ? "Photos and video (required)" : "Photos"} done={a.counts.photos >= 2 && (!loan || a.counts.video > 0)}>
            <div className="small">{a.counts.photos} photo(s){loan ? ` · video ${a.counts.video ? "recorded" : "needed"}` : a.counts.video ? " · video recorded" : ""}</div>
            <div className="row wrap" style={{ gap: 8 }}>
              <Pick label="Add photo" disabled={!!busy || approved} onData={u => ev("photo", u)} /><Demo kind="photo" label="Piece photo" />
              <Pick label="Add video" accept="video/*" ghost disabled={!!busy || approved} onData={u => ev("video", u)} /><Demo kind="video" label="Video" clip="video/webm" />
            </div>
            <Err at="photo" /><Err at="video" />
            <G only={["photo", "video"]} />
          </Sub>

          <Sub title={loan ? "Old bill (required for a loan)" : "Old bill (optional)"} done={!!a.bill} note={loan ? undefined : "Optional"}>
            {a.bill ? <div className="small">{a.bill.shop ?? "shop not read"} · {a.bill.date ?? "date ?"} · claims {a.bill.karat ?? "karat not read"} · {a.bill.item ?? ""} {a.bill.weightG ? `${a.bill.weightG} g` : ""} <span className="tiny muted">({a.bill.source})</span></div> : <div className="small muted">No bill read. The claim on the bill is shown next to the test result.</div>}
            <div className="row wrap" style={{ gap: 8 }}><Pick label="Photo of old bill" max={2400} disabled={!!busy || approved} onData={u => ev("bill", u)} /><Demo kind="bill" label="Bill reading" /></div>
            <Err at="bill" />
            <G only={["bill"]} />
          </Sub>

          <Sub title="HUID check (if hallmarked)" done={!!a.huid} note="If hallmarked">
            <div className="small muted">Check the HUID in the BIS CARE app, then upload the result screenshot: HUID, purity, weight and date are read from it.</div>
            {a.huid && <div className="small"><b>HUID {a.huid.huid}</b> · {a.huid.articleType} · {a.huid.purity} · {a.huid.grossWeightG} g · hallmarked {a.huid.hallmarkDate} by {a.huid.ahc}
              {a.huid.checks.map((c: any) => <div key={c.text} style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}>{c.text}</div>)}
              {a.weight?.grossMg && a.huid.grossWeightG && <div style={{ color: Math.abs(Number(a.weight.grossMg) / 1000 - a.huid.grossWeightG) <= 0.05 ? "var(--fair)" : "var(--unfair)" }}>Scale {(Number(a.weight.grossMg) / 1000).toFixed(3)} g vs BIS {a.huid.grossWeightG} g</div>}
              <div className="tiny muted">{a.huid.source}</div></div>}
            <div className="row wrap" style={{ gap: 8 }}><Pick label="BIS CARE screenshot" max={2400} disabled={!!busy || approved} onData={u => ev("bis", u)} /><Demo kind="bis" label="BIS CARE reading" /></div>
            <Err at="bis" />
            <G only={["bis"]} />
          </Sub>

          <Sub title="Weight from the scale photo" done={!!a.weight?.grossMg} locked={lockedTill1}>
            <div className="small muted">Photograph the weighing scale's display with the piece on it. The weight is read from the photo; it cannot be typed.</div>
            {a.weight?.grossMg && <div className="small"><b>{(Number(a.weight.grossMg) / 1000).toFixed(3)} g</b> gross <span className="tiny muted">({a.weight.weightSource})</span>{a.weight.lessMg && <> · less {(Number(a.weight.lessMg) / 1000).toFixed(3)} g stones / dirt <span className="tiny muted">({a.weight.lessSource})</span></>}</div>}
            <div className="row wrap" style={{ gap: 8 }}>
              <Pick label="Photo of scale display" disabled={!!busy || approved} onData={u => ev("weight", u)} /><Demo kind="weight" label="Weight reading" />
              <Pick label="Stones / dirt weight (if any)" ghost disabled={!!busy || approved || !a.weight} onData={u => ev("less", u)} /><Demo kind="less" label="Stones weight" />
            </div>
            <Err at="weight" /><Err at="less" />
            <G only={["weight", "less"]} />
          </Sub>

          <Sub title="Size on the Kasauti mat" done={!!(a.size?.mm?.length && a.size?.mm?.width)} locked={lockedTill1} note={a.size?.mm?.length && !a.size?.mm?.height ? "Height optional" : undefined}>
            <ScaleStep key={a.id} deal={d} article={a} locked={!!busy || approved} onDone={setData} />
            <G only={["scale", "view"]} />
          </Sub>

          <Sub title="Purity test" done={!!a.test} locked={lockedTill1 || (!a.weight?.grossMg && "Weigh the piece first.")}>
            <TestStep d={d} a={a} busy={!!busy || approved} ev={ev} call={call} Err={Err} Demo={Demo} setData={setData} />
            <G only={["report", "machine_video", "test_photo", "voice", "after"]} />
          </Sub>

          {loan && d.status === "pledged" && <Sub title="Release: weigh again" done={!!a.releaseCheck?.ok}>
            {a.releaseCheck && <div className="small" style={{ color: a.releaseCheck.ok ? "var(--fair)" : "var(--unfair)" }}>Weighed at release {a.releaseCheck.grams} g, {a.releaseCheck.diffMg} g difference: {a.releaseCheck.ok ? "matches the pledge" : "does not match the pledge"}</div>}
            <div className="row wrap" style={{ gap: 8 }}>
              <Pick label="Weight at release" disabled={!!busy} onData={u => ev("release_weight", u)} /><Demo kind="release_weight" label="Weight at release" />
              <Pick label="Photo at release" ghost disabled={!!busy} onData={u => ev("release_photo", u)} /><Demo kind="release_photo" label="Release photo" />
            </div>
            <Err at="release_weight" /><Err at="release_photo" />
            <G only={["release_weight", "release_photo"]} />
          </Sub>}

          {!loan && approved && <Sub title="Melting (optional)" done={a.counts.meltPhotos > 0}>
            <div className="small muted">After the final consent the gold belongs to the shop. Photos of melting are kept with the record.</div>
            <div className="row wrap" style={{ gap: 8 }}><Pick label="Melting photo" ghost disabled={!!busy || closed} onData={u => ev("melt", u)} /><Demo kind="melt" label="Melting photo" /></div>
            <Err at="melt" />
            <G only={["melt"]} />
          </Sub>}
        </div>
      </Step>

      <Step n={++n} title="Consent to test (OTP)" done={!!D.otp1At}>
        {D.otp1At ? <div className="small">Given by the {D.otp1By === "copilot" ? "family co-pilot" : "customer"}. Weighing, measuring and testing are open for every piece.</div> : <>
          <Checklist items={ck.otp1} />
          <OtpBox deal={d} purpose="otp1" ready={ck.otp1Ready && !d.paused} setData={setData} />
        </>}
      </Step>

      {d.mode === "exchange" && <Step n={++n} title="New jewellery" done={!!D.newItem} locked={lockedTill1}><NewItem d={d} call={call} Err={Err} locked={!!busy || approved} /></Step>}
      {loan && <Step n={++n} title="Loan amount" done={!!D.requestedPaise} note="Optional" locked={lockedTill1}><LoanAmount d={d} call={call} Err={Err} locked={!!busy || approved} /></Step>}
      {!loan && <Step n={++n} title="Payment mode" done={!!D.payment} locked={lockedTill1}>
        <div className="row wrap" style={{ gap: 6 }}>{[["cash", "Cash"], ["bank", "Bank transfer"], ["upi", "UPI"], ...(d.mode === "exchange" ? [["adjusted", "Adjusted in the bill"]] : [])].map(([k, l]) =>
          <button key={k} className={`chip${D.payment === k ? " on" : ""}`} disabled={!!busy || approved} onClick={() => call("payment", "/payment", { mode: k })}>{l}</button>)}</div>
        <Err at="payment" />
      </Step>}

      <Step n={++n} title="Final consent: result and calculation (OTP)" done={approved} locked={lockedTill1}>
        {approved ? <div className="small">Given by the {D.otp2By === "copilot" ? "family co-pilot" : "customer"}. The record is signed and cannot be changed.</div> : <>
          <Checklist items={ck.otp2} />
          <OtpBox deal={d} purpose="otp2" ready={ck.otp2Ready && !d.paused} setData={setData} />
        </>}
        <Calc r={d.result} />
      </Step>

      <Step n={++n} title="Handshake report" done={approved} locked={!approved && "Ready after the final consent."}>
        <div className="small">The same signed record for the shop and the customer{d.copilot ? " and the family co-pilot" : ""}: every photo, reading, consent and the calculation.</div>
        <div className="row wrap" style={{ gap: 8 }}>
          <a className="btn sm" href={reportUrl} target="_blank" rel="noreferrer">Open report</a>
          <a className="btn sm ghost" href={`https://wa.me/91${d.customer.phone}?text=${encodeURIComponent(`Your Kasauti report for the ${MODE_LABEL[d.mode].toLowerCase()}: ${reportUrl}`)}`} target="_blank" rel="noreferrer">Send to customer on WhatsApp</a>
          {d.copilot && <a className="btn sm ghost" href={`https://wa.me/91${d.copilot.phone}?text=${encodeURIComponent(`Final report for ${d.customer.name}'s ${MODE_LABEL[d.mode].toLowerCase()}: ${location.origin}/d/${d.id}?k=${d.copilotKey}`)}`} target="_blank" rel="noreferrer">Send to {d.copilot.name}</a>}
        </div>
        {loan && approved && <LoanAfter d={d} setData={setData} />}
        {!loan && d.status === "approved" && <div className="row wrap" style={{ gap: 8 }}>
          <span className="small muted">The pieces are in Stock as "old gold to melt".</span>
          <button className="btn sm" disabled={!!busy} onClick={() => call("close", "/close", {})}>Close deal</button><Err at="close" />
        </div>}
      </Step>

      {!approved && !closed && <div className="card stack">
        <div className="small muted">Customer does not agree, or wants the jewellery back? Stop the deal. Everything is returned and the record keeps why.</div>
        <StopDeal call={call} Err={Err} />
      </div>}
      {d.status === "stopped" && <div className="card err">This deal was stopped. The jewellery was returned to the customer.</div>}

      <div className="card stack"><h3 style={{ margin: 0 }}>All evidence</h3><Gallery files={[...d.files, ...d.customerFiles]} /></div>
      <div className="card stack"><h3 style={{ margin: 0 }}>Timeline</h3><Timeline events={d.events} /></div>
    </div>
  </>;
}

function TestStep({ d, a, busy, ev, call, Err, Demo, setData }: any) {
  const [method, setMethod] = useState<"lab" | "machine" | "self">(a.test?.method === "self" ? "self" : a.test?.measuredBy === "machine" ? "machine" : "lab");
  const [self, setSelf] = useState({ purityBp: "9160", technique: "touchstone" });
  const [meltAsk, setMeltAsk] = useState(false);
  const loan = d.mode === "pledge";
  const label: Record<string, string> = { lab: "Lab report", machine: "Machine in the shop", self: "Jeweller's own test" };
  const T = a.test;
  return <div className="stack">
    {T && <div className="small"><b>{(Number(T.purityBp) / 100).toFixed(2)}%</b> by {T.method === "self" ? `the jeweller's own test (${T.technique})` : T.method === "simulated" ? "SIMULATED reading" : `${T.measuredBy}${T.reportNo ? `, report ${T.reportNo}` : ""}${T.lab ? `, ${T.lab}` : ""}`}
      {T.note && <div className="tiny" style={{ color: "#8A5A00" }}>{T.note}</div>}
      {T.method !== "self" && <div className="tiny muted">{[T.date && `dated ${T.date}${T.time ? ` ${T.time}` : ""}`, T.customerName && `name on report: ${T.customerName}`, T.sampleType && `sample: ${T.sampleType}`, T.sampleWeightG && `sample ${T.sampleWeightG} g`, T.karat && `karat ${T.karat}`, T.fineG && `fine ${T.fineG} g`].filter(Boolean).join(" · ")}</div>}
      {T.elements?.length > 0 && <div className="tiny muted">Other metals: {T.elements.filter((e: any) => e.pct > 0).map((e: any) => `${e.name} ${e.pct}%`).join(", ") || "none listed above 0%"}</div>}
      {T.checks?.map((c: any) => <div key={c.text} className="tiny" style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}>{c.text}</div>)}
    </div>}
    <div className="seg">{(["lab", "machine", "self"] as const).map(m => <button key={m} className={method === m ? "on" : ""} onClick={() => setMethod(m)}>{label[m]}</button>)}</div>

    {!loan && <div className="card flat stack">
      {a.meltApproved ? <div className="small" style={{ color: "var(--fair)" }}>Consent to melt given for {a.label}: a melted sample (RAWA, DHELA) or melting test can be recorded.</div> : <>
        <div className="small">Will this piece be melted for testing (lab RAWA / DHELA sample, or a melting test)? Melting cannot be undone, so it needs the customer's consent first.</div>
        {!meltAsk ? <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => setMeltAsk(true)}>Yes, it will be melted: ask for consent to melt</button>
          : <OtpBox deal={d} purpose="melt" articleIds={[a.id]} ready={!d.paused} setData={setData} />}
      </>}
    </div>}

    {method === "lab" && <>
      <div className="row wrap" style={{ gap: 6 }}>
        <button className={`chip${!a.sentOut ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { articleId: a.id, sentOut: false })}>Tested in the shop</button>
        <button className={`chip${a.sentOut && a.sentBy === "shop" ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { articleId: a.id, sentOut: true, sentBy: "shop" })}>Sent to a lab by the shop</button>
        <button className={`chip${a.sentOut && a.sentBy === "customer" ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { articleId: a.id, sentOut: true, sentBy: "customer" })}>Customer took it to a lab</button>
      </div>
      <div className="small muted">Photograph the lab's report (sideways is fine): lab, date, name, sample type and weight, purity, karat, fine weight and the metal list are read from it and checked.</div>
      <div className="row wrap" style={{ gap: 8 }}><Pick label="Photo of lab report" max={2400} disabled={busy} onData={(u: string) => ev("report", u, { method: "lab" })} /><Demo kind="report" label="Lab report" extra={{ method: "lab" }} />
        {d.isDemo && a.meltApproved && <Demo kind="report" label="RAWA lab report" extra={{ method: "lab", simulatedSample: "RAWA" }} />}</div>
      {a.sentOut && <>
        <div className="small muted">Back from the lab: weigh it again on a scale photo. It must match the weight before testing.</div>
        {a.afterCheck && <div className="small" style={{ color: a.afterCheck.ok ? "var(--fair)" : "var(--unfair)" }}>Back at {a.afterCheck.grams} g, {a.afterCheck.diffMg} g difference: {a.afterCheck.ok ? "same piece" : "does not match; check before going on"}</div>}
        <div className="row wrap" style={{ gap: 8 }}><Pick label="Weight after the test" ghost disabled={busy} onData={(u: string) => ev("after", u)} /><Demo kind="after" label="Weight after test" /></div>
      </>}
    </>}

    {method === "machine" && <>
      <div className="small muted">Photo of the machine's result screen (read automatically) and a short video of the test.</div>
      <div className="row wrap" style={{ gap: 8 }}>
        <Pick label="Photo of machine result" disabled={busy} onData={(u: string) => ev("report", u, { method: "machine" })} /><Demo kind="report" label="Machine reading" extra={{ method: "machine" }} />
        <Pick label="Video of the test" accept="video/*" ghost disabled={busy} onData={(u: string) => ev("machine_video", u)} /><Demo kind="machine_video" label="Machine video" clip="video/webm" />
      </div>
      <div className="tiny">{a.counts.machineVideo ? "Machine video recorded" : "Machine video needed"}</div>
    </>}

    {method === "self" && <>
      <div className="small muted">Photos all through the test, then a voice note of your judgement. A surface test (about ±2%): the report says so. Melting needs the consent to melt above.</div>
      <div className="small">{a.counts.selfPhotos} test photo(s) · voice note {a.counts.voice ? "recorded" : "needed"}</div>
      <div className="row wrap" style={{ gap: 8 }}><Pick label="Test photo" disabled={busy} onData={(u: string) => ev("test_photo", u)} /><Demo kind="test_photo" label="Test photo" /></div>
      <VoiceNote disabled={busy} onData={u => ev("voice", u)} />
      <div className="grid2">
        <Field label="Your judgement"><select className="in" value={self.purityBp} onChange={e => setSelf({ ...self, purityBp: e.target.value })}>{GRADES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="How you tested"><select className="in" value={self.technique} onChange={e => setSelf({ ...self, technique: e.target.value })}><option value="touchstone">Touchstone</option><option value="acid">Acid</option>{!loan && <option value="melt">Melting</option>}</select></Field>
      </div>
      <button className="btn" disabled={busy} onClick={() => call("self", "/self-test", { articleId: a.id, ...self })}>Record my test result</button>
    </>}
    <Err at="self" /><Err at="report" /><Err at="after" /><Err at="machine_video" /><Err at="test_photo" /><Err at="voice" /><Err at="sent" />
  </div>;
}

function NewItem({ d, call, Err, locked }: any) {
  const N = d.data.newItem;
  const [f, setF] = useState({ name: N?.name ?? "", netG: N ? (Number(N.netMg) / 1000).toFixed(3) : "", purityBp: N?.purityBp ?? "9160", makingPct: N ? (Number(N.makingBp) / 100).toFixed(2) : "12", huid: N?.huid ?? "" });
  const table = d.data.rates.table;
  return <div className="stack">
    <div className="small muted">The new jewellery from your stock, at that karat's selling rate (fixed when the deal started), with making and 3% GST.</div>
    <div className="grid3">
      <Field label="Item"><input className="in" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Net weight (g)"><input className="in" inputMode="decimal" value={f.netG} onChange={e => setF({ ...f, netG: e.target.value })} /></Field>
      <Field label="Karat"><select className="in" value={f.purityBp} onChange={e => setF({ ...f, purityBp: e.target.value })}>{GRADES.filter(([v]) => table[v]).map(([v, l]) => <option key={v} value={v}>{l} · {inr(Number(table[v].sell) / 100, 0)}/g</option>)}</select></Field>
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
    <div className="small muted">The shop lends up to its loan-to-value limit of the tested gold value of all pieces (Settings). Leave empty for the full amount, or enter a smaller amount the customer wants. Term: {d.data.loanMonths} months.</div>
    <div className="row" style={{ gap: 8 }}><input className="in" inputMode="decimal" placeholder="Full amount" value={amt} onChange={e => setAmt(e.target.value)} />
      <button className="btn" disabled={locked} onClick={() => call("amt", "/loan-amount", { amount: amt })}>Save</button></div>
    <Err at="amt" />
  </div>;
}

function LoanAfter({ d, setData }: any) {
  const { data: loans } = useLoad(() => shopApi<any[]>("/shop/loans"), [d.status]);
  const loan = loans?.find(l => l.dealId === d.id);
  const arts: any[] = d.data.articles;
  const ready = arts.every(a => a.releaseCheck?.ok) && arts.some(a => a.counts.releasePhotos > 0);
  return <div className="stack">
    {loan && <div className="small">Loan {inr(loan.principal)} · now owes <b>{inr(loan.owed.total)}</b> · <a href={`/loans/${loan.id}`} onClick={e => { e.preventDefault(); go(`/loans/${loan.id}`); }}>payments and loan record</a></div>}
    {d.status === "pledged" && <>
      <h3 style={{ margin: "6px 0 0" }}>Release the jewellery</h3>
      <div className="small muted">When the loan is fully paid: weigh every piece again (in each piece's "Release" step above, it must match the pledge), take a photo, then the customer confirms with an OTP.</div>
      <Checklist items={arts.map(a => [`${a.label}: weighed at release and matches`, !!a.releaseCheck?.ok] as [string, boolean])} />
      <OtpBox deal={d} purpose="release" ready={ready} setData={setData} />
    </>}
    {d.status === "released" && <div className="small" style={{ color: "var(--fair)" }}>Released to the customer.</div>}
  </div>;
}

function StopDeal({ call, Err }: any) {
  const [reason, setReason] = useState("");
  return <><div className="row" style={{ gap: 8 }}><input className="in" placeholder="Why (customer disagreed with the test, wants it back...)" value={reason} onChange={e => setReason(e.target.value)} />
    <button className="btn ghost" onClick={() => reason.trim() && confirm("Stop this deal and return the jewellery?") && call("stop", "/stop", { reason })}>Stop deal</button></div><Err at="stop" /></>;
}
