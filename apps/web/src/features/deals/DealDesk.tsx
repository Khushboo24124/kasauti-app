// The deal screen: one step per page, with Back and Next.
// Next locks the step. Going back shows it locked; to change a locked step the customer must allow it by OTP.
// OTPs: agree to testing (before the purity check), accept the result (after it), final OK (after the bill).
// Several pieces in one deal: each page shows every piece.
import { useEffect, useState, type ReactNode } from "react";
import { Header, Field } from "../../components/layout";
import { Back, Checklist, Gallery, Msg, Pick, Timeline, VoiceNote, type FileRef } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { go } from "../../lib/router";
import { demoClip, demoImage } from "../../lib/media";
import { GRADES, KINDS, MODE_LABEL, STATUS_LABEL, statusBadge } from "../customers/labels";
import { inr } from "../../lib/format";
import { ScaleStep } from "./ScaleStep";
import { Calc } from "./Calc";
import { OtpBox } from "./OtpBox";
import { receiptCanvas, shareReceipt } from "../../lib/receipt";

type Page = { key: string; title: string; lockStep?: string; hint: string };

export function DealDesk({ id }: { id: string }) {
  const { data: d, err, setData, reload } = useLoad(() => shopApi<any>(`/shop/deals/${id}`), [id]);
  // the step on screen is remembered per deal, so leaving and coming back opens the same step
  const stepKey = `kasauti.step.${id}`;
  const [pageKey, setPageKey] = useState<string | null>(() => { try { return localStorage.getItem(stepKey); } catch { return null; } });
  const [editAsk, setEditAsk] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ at: string; text: string } | null>(null);
  const [more, setMore] = useState(false);
  // an upload in progress or one that failed: shown at once, so the jeweller sees the photo went up and what happened
  const [pending, setPending] = useState<Record<string, { art: string; kind: string; url: string; status: "busy" | "error"; text?: string }>>({});
  // while an OTP waits, look for a co-pilot approval or pause every few seconds
  useEffect(() => { if (!d?.otpPurpose && !d?.paused) return; const t = setInterval(reload, 5000); return () => clearInterval(t); }, [d?.otpPurpose, d?.paused, reload]);
  if (err) return <><Header sub="Deal" /><div className="page"><div className="err">{err}</div></div></>;
  if (!d) return <><Header sub="Deal" /><div className="page muted">Loading...</div></>;

  const D = d.data, arts: any[] = D.articles, loan = d.mode === "pledge";
  const approved = !!D.otp2At, closed = ["closed", "released", "stopped"].includes(d.status);
  const locked = (step?: string) => !!step && (approved || closed || (D.locked ?? []).includes(step));
  const ck = d.checklist;

  const pages: Page[] = [
    { key: "pieces", title: "Jewellery in this deal", lockStep: "pieces", hint: "Add every piece the customer brought. Each piece is checked on its own." },
    { key: "bill", title: "Old bill and hallmark (HUID)", lockStep: "bill", hint: loan ? "A gold loan needs the old bill of each piece. Add the BIS CARE screenshot if the piece is hallmarked." : "Both are optional. The bill's karat is shown next to the test result; the HUID is checked on BIS CARE." },
    { key: "weight", title: "Weight", lockStep: "weight", hint: "Photo of the weighing scale display with the piece on it. The weight is read from the photo; nobody types it." },
    ...(loan ? [{ key: "photos", title: "Photos of the jewellery", lockStep: "photos", hint: "At least 2 photos and a short video of each piece." }] : []),
    { key: "mat", title: "Size on the Kasauti mat", lockStep: "mat", hint: loan ? "Put the piece on the printed Kasauti mat and take a photo from above. Height is optional." : "Put the piece on the printed Kasauti mat and take a photo from above. This is also the piece's photo in the record. Height is optional." },
    { key: "consent", title: "Customer agrees to testing", hint: "The customer checks everything so far and agrees by OTP. Purity checking starts only after this." },
    { key: "test", title: "Check gold purity", lockStep: "test", hint: "Check each piece. You can check more than once (for example in the shop first, then at a lab) and choose which result goes on the bill." },
    { key: "result", title: "Customer accepts the result", hint: "The customer sees the purity result of every piece and accepts it by OTP." },
    { key: "deal", title: loan ? "Loan amount" : d.mode === "exchange" ? "New jewellery and payment" : "Payment", lockStep: "deal", hint: loan ? "The shop lends up to its limit of the gold value. Leave empty for the full amount." : d.mode === "exchange" ? "The new jewellery from your stock, then how the balance is paid." : "How the shop pays the customer." },
    { key: "final", title: "Final bill and customer's OK", hint: "The full calculation. The customer agrees by OTP; then the record is signed and cannot be changed." },
    { key: "report", title: loan ? "Report and loan" : "Report", hint: "The same signed report for the shop and the customer." },
  ];
  const done: Record<string, boolean> = {
    pieces: arts.length > 0,
    bill: !loan || arts.every(a => !!a.bill),
    weight: arts.every(a => !!a.weight?.grossMg),
    photos: !loan || arts.every(a => a.counts.photos >= 2 && a.counts.video > 0),
    mat: arts.every(a => !!a.size?.mm?.length && !!a.size?.mm?.width),
    consent: !!D.otp1At,
    test: ck.resultReady,
    result: !!D.resultAt,
    deal: loan || (d.mode === "exchange" ? !!D.newItem && !!D.payment : !!D.payment),
    final: approved,
    report: closed,
  };
  // open on the first step not yet confirmed with Next (a locked step counts as confirmed)
  const firstRaw = pages.findIndex(p => p.lockStep ? !locked(p.lockStep) && !(p.key === "pieces" && D.otp1At) : !done[p.key]);
  const first = firstRaw === -1 ? pages.length - 1 : firstRaw;
  const saved = pageKey ? pages.findIndex(p => p.key === pageKey) : -1;
  const i = saved >= 0 ? saved : Math.min(first, pages.length - 1);
  const setPage = (k: number) => { const key = pages[Math.max(0, Math.min(k, pages.length - 1))].key; setPageKey(key); setEditAsk(false); try { localStorage.setItem(stepKey, key); } catch { /* private mode */ } };
  const P = pages[i];
  const isLocked = locked(P.lockStep) || (P.key === "pieces" && !!D.otp1At);

  const call = async (at: string, path: string, body: unknown) => {
    setBusy(at); setMsg(null);
    try { setData(await shopApi(`/shop/deals/${id}${path}`, { body })); return true; }
    catch (e: any) { setMsg({ at, text: e.message }); return false; } finally { setBusy(null); }
  };
  const next = async () => {
    if (P.lockStep && !locked(P.lockStep) && !approved) { if (!(await call("next", "/lock", { step: P.lockStep }))) return; }
    setPage(i + 1); scrollTo(0, 0);
  };
  const back = () => { setPage(i - 1); scrollTo(0, 0); };
  const Err = ({ at }: { at: string }) => msg?.at === at ? <Msg text={msg.text} bad /> : null;
  const ev = async (art: any, kind: string, dataUrl: string, extra: object = {}, simulate = false) => {
    const key = `${art.id}:${kind}`;
    setPending(p => ({ ...p, [key]: { art: art.id, kind, url: dataUrl, status: "busy" } }));
    setBusy(kind); setMsg(null);
    try {
      setData(await shopApi(`/shop/deals/${id}/evidence`, { body: { kind, articleId: art.id, dataUrl, simulate, ...extra } }));
      setPending(p => { const n = { ...p }; delete n[key]; return n; });
      return true;
    } catch (e: any) {
      setPending(p => ({ ...p, [key]: { art: art.id, kind, url: dataUrl, status: "error", text: e.message } }));
      return false;
    } finally { setBusy(null); }
  };
  const PendingOf = ({ art }: { art: any }) => {
    const list = Object.entries(pending).filter(([, v]) => v.art === art.id);
    if (!list.length) return null;
    return <div className="row wrap" style={{ gap: 8 }}>{list.map(([k, v]) => <div key={k} className="card flat stack" style={{ padding: 6, width: 200, gap: 4, borderColor: v.status === "error" ? "var(--unfair)" : "var(--gold)" }}>
      {v.url.startsWith("data:image") ? <img src={v.url} alt="" style={{ width: "100%", height: 110, objectFit: "cover", borderRadius: 6 }} /> : <div className="tiny muted">{v.url.startsWith("data:video") ? "Video" : v.url.startsWith("data:audio") ? "Voice note" : "File"}</div>}
      <div className="tiny"><b>{(KIND_NAME[v.kind] ?? v.kind)}</b></div>
      {v.status === "busy" ? <div className="tiny" style={{ color: "#8A5A00" }}>Uploading and reading... please wait</div>
        : <><div className="tiny" style={{ color: "var(--unfair)" }}>Not saved: {v.text}</div>
          <button className="btn sm ghost" onClick={() => setPending(p => { const n = { ...p }; delete n[k]; return n; })}>Remove</button></>}
    </div>)}</div>;
  };
  const Demo = ({ art, kind, label, extra, clip }: { art: any; kind: string; label: string; extra?: object; clip?: string }) =>
    d.isDemo && !isLocked ? <button className="btn sm ghost" disabled={!!busy} onClick={() => ev(art, kind, clip ? demoClip(clip) : demoImage(`${art.label}: ${label}`), extra, true)}>Demo: SIMULATED {label.toLowerCase()}</button> : null;
  const remove = (f: FileRef) => call("rm", `/files/${f.id}/remove`, { reason: "wrong upload" });
  const G = ({ art, only }: { art: any; only: string[] }) => <Gallery files={d.files} only={only} article={art.id} onRemove={isLocked || approved ? undefined : remove} />;
  const pieceCard = (a: any, body: ReactNode) => <div key={a.id} className="card flat stack"><b>{a.label}{a.huid ? ` · HUID ${a.huid.huid}` : ""}</b>{body}<PendingOf art={a} /></div>;

  return <>
    <Header sub={MODE_LABEL[d.mode]} right={<Back onClick={() => go(`/customers/${d.customer.id}`)} label={d.customer.name} />} />
    <div className="page">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div><h2 className="serif" style={{ marginBottom: 2 }}>{d.customer.name} · {arts.length} piece{arts.length > 1 ? "s" : ""}</h2>
          <div className="tiny muted">Deal {d.id} · OTP by {d.otpChannel === "sms" ? "SMS" : "WhatsApp"} · {d.copilot ? `family co-pilot ${d.copilot.name}` : "customer only"} · {d.customer.idDoc ? `ID ending ${d.customer.idDoc.last4}` : "no ID, age not checked"}</div></div>
        <span className={statusBadge(d.status, d.paused)}>{d.paused ? "Paused by co-pilot" : STATUS_LABEL[d.status]}</span>
      </div>
      {d.isDemo && <div className="demo-banner">Demo shop: buttons marked SIMULATED use sample readings, not real photos.</div>}
      {D.blocked && <div className="err card">{D.blocked}</div>}
      {d.concerns?.length > 0 && <CustomerMessages d={d} reload={reload} />}
      {d.paused && <div className="err card">The family co-pilot paused this deal. Wait for them to resume it, or stop the deal.</div>}

      {/* progress: every step as a small dot, the current one named */}
      <div className="tabs" style={{ gap: 4 }}>
        {pages.map((p, k) => <button key={p.key} className={`chip${k === i ? " on" : ""}`} style={{ padding: "4px 10px", opacity: k > first && !done[p.key] && k !== i ? 0.5 : 1 }}
          onClick={() => k <= Math.max(first, i) && setPage(k)} title={p.title}>{k + 1}{done[p.key] ? " ✓" : ""}</button>)}
      </div>

      <div className="card stack">
        <div className="tiny muted">Step {i + 1} of {pages.length}</div>
        <h2 style={{ margin: 0 }}>{P.title}</h2>
        <div className="small muted">{P.hint}</div>
        {isLocked && !approved && !closed && P.lockStep && <div className="card flat stack" style={{ borderColor: "#E5C46B" }}>
          {P.key === "pieces" && D.otp1At
            ? <div className="small"><b>Saved and locked.</b> The customer agreed to testing these pieces; start a new deal for more.</div>
            : <>
              <div className="row wrap" style={{ justifyContent: "space-between", gap: 8 }}>
                <div className="small"><b>Saved and locked.</b> Everything saved on this step is shown below. Something wrong? Press Edit: the customer gets an OTP, and only after they allow it can you change or remove anything here.</div>
                {!(editAsk || D.pendingUnlock === P.lockStep) && <button className="btn sm" onClick={() => setEditAsk(true)}>Edit</button>}
              </div>
              {(editAsk || D.pendingUnlock === P.lockStep) && <OtpBox deal={d} purpose="unlock" step={P.lockStep} ready={!d.paused} setData={setData} />}
            </>}
        </div>}
        {!isLocked && P.lockStep && (D.unlocks ?? []).some((u: any) => u.step === P.lockStep) && !(D.locked ?? []).includes(P.lockStep) && !approved
          && <div className="small" style={{ color: "#8A5A00" }}>The customer allowed changes on this step. Make the change, then press Next to save and lock it again.</div>}

        {P.key === "pieces" && <Pieces d={d} locked={isLocked} call={call} busy={!!busy} Err={Err} />}

        {P.key === "bill" && arts.map(a => pieceCard(a, <>
          <div className="small"><b>Old bill</b> {loan ? "(needed for a loan)" : "(optional)"}: {a.bill ? <>{a.bill.shop ?? "shop not read"} · {a.bill.date ?? "date ?"} · says {a.bill.karat ?? "karat not read"} {a.bill.weightG ? `· ${a.bill.weightG} g` : ""} <span className="tiny muted">({a.bill.source})</span></> : <span className="muted">not added</span>}</div>
          {!isLocked && <div className="row wrap" style={{ gap: 8 }}><Pick label="Photo of old bill" max={2400} disabled={!!busy} onData={u => ev(a, "bill", u)} /><Demo art={a} kind="bill" label="Bill reading" /></div>}
          <div className="small"><b>Hallmark (HUID)</b> (if the piece is hallmarked): {a.huid ? <>{a.huid.huid} · {a.huid.purity} · {a.huid.grossWeightG} g · {a.huid.hallmarkDate} {a.huid.checks.map((c: any) => <span key={c.text} style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}> · {c.text}</span>)} <span className="tiny muted">({a.huid.source})</span></> : <span className="muted">not added</span>}</div>
          {!isLocked && <div className="row wrap" style={{ gap: 8 }}><Pick label="BIS CARE screenshot" max={2400} disabled={!!busy} onData={u => ev(a, "bis", u)} /><Demo art={a} kind="bis" label="BIS CARE reading" /></div>}
          <G art={a} only={["bill", "bis"]} />
        </>))}

        {P.key === "weight" && arts.map(a => pieceCard(a, <>
          {a.weight?.grossMg ? <div className="small"><b>{(Number(a.weight.grossMg) / 1000).toFixed(3)} g</b> <span className="tiny muted">({a.weight.weightSource})</span>{a.weight.lessMg && <> · stones / dirt {(Number(a.weight.lessMg) / 1000).toFixed(3)} g</>}</div> : <div className="small muted">Not weighed yet.</div>}
          {a.huid?.grossWeightG && a.weight?.grossMg && <div className="small" style={{ color: Math.abs(Number(a.weight.grossMg) / 1000 - a.huid.grossWeightG) <= 0.05 ? "var(--fair)" : "var(--unfair)" }}>Hallmark record says {a.huid.grossWeightG} g</div>}
          {!isLocked && <div className="row wrap" style={{ gap: 8 }}>
            <Pick label="Photo of scale display" disabled={!!busy} onData={u => ev(a, "weight", u)} /><Demo art={a} kind="weight" label="Weight reading" />
            <Pick label="Stones / dirt (if any)" ghost disabled={!!busy || !a.weight} onData={u => ev(a, "less", u)} /><Demo art={a} kind="less" label="Stones weight" />
          </div>}
          <G art={a} only={["weight", "less"]} />
        </>))}

        {P.key === "photos" && arts.map(a => pieceCard(a, <>
          <div className="small">{a.counts.photos} photo(s){loan || a.counts.video ? ` · video ${a.counts.video ? "added" : "needed"}` : ""}</div>
          {!isLocked && <div className="row wrap" style={{ gap: 8 }}>
            <Pick label="Add photo" disabled={!!busy} onData={u => ev(a, "photo", u)} /><Demo art={a} kind="photo" label="Piece photo" />
            <Pick label="Add video" accept="video/*" ghost disabled={!!busy} onData={u => ev(a, "video", u)} /><Demo art={a} kind="video" label="Video" clip="video/webm" />
          </div>}
          <G art={a} only={["photo", "video"]} />
        </>))}

        {P.key === "mat" && arts.map(a => pieceCard(a, <>
          {isLocked ? <div className="small">{a.size?.mm ? `Length ${a.size.mm.length} mm · width ${a.size.mm.width} mm${a.size.mm.height ? ` · height ${a.size.mm.height} mm` : ""}` : "Not measured."}</div>
            : <ScaleStep deal={d} article={a} locked={!!busy} onDone={setData} />}
          <G art={a} only={["scale", "view"]} />
        </>))}

        {P.key === "consent" && (D.otp1At ? <div className="small" style={{ color: "var(--fair)" }}>The {D.otp1By === "copilot" ? "family co-pilot" : "customer"} agreed to testing.</div> : <>
          <Checklist items={ck.otp1} />
          <OtpBox deal={d} purpose="otp1" ready={ck.otp1Ready && !d.paused} setData={setData} />
        </>)}

        {P.key === "test" && arts.map(a => pieceCard(a, <Purity d={d} a={a} locked={isLocked} busy={!!busy} ev={ev} call={call} Err={Err} Demo={Demo} setData={setData} G={G} />))}

        {P.key === "result" && (D.resultAt ? <div className="small" style={{ color: "var(--fair)" }}>The {D.resultBy === "copilot" ? "family co-pilot" : "customer"} accepted the result.</div> : <>
          {arts.map(a => <div key={a.id} className="small"><b>{a.label}:</b> {a.test ? `${(Number(a.test.purityBp) / 100).toFixed(2)}% (${testName(a.test)})` : "not checked yet"}</div>)}
          <Checklist items={ck.result} />
          <OtpBox deal={d} purpose="result" ready={ck.resultReady && !d.paused} setData={setData} />
        </>)}

        {P.key === "deal" && <>
          {d.mode === "exchange" && <NewItem d={d} call={call} Err={Err} locked={isLocked || !!busy} />}
          {loan && <LoanAmount d={d} call={call} Err={Err} locked={isLocked || !!busy} />}
          {!loan && <div className="stack"><b className="small">How is it paid?</b>
            <div className="row wrap" style={{ gap: 6 }}>{[["cash", "Cash"], ["bank", "Bank transfer"], ["upi", "UPI"], ...(d.mode === "exchange" ? [["adjusted", "Adjusted in the bill"]] : [])].map(([k, l]) =>
              <button key={k} className={`chip${D.payment === k ? " on" : ""}`} disabled={!!busy || isLocked} onClick={() => call("payment", "/payment", { mode: k })}>{l}</button>)}</div>
            <Err at="payment" /></div>}
        </>}

        {P.key === "final" && <>
          {approved ? <div className="small" style={{ color: "var(--fair)" }}>The {D.otp2By === "copilot" ? "family co-pilot" : "customer"} gave the final OK. The record is signed.</div> : <>
            <Checklist items={ck.otp2} />
            <OtpBox deal={d} purpose="otp2" ready={ck.otp2Ready && !d.paused} setData={setData} />
          </>}
          <Calc r={d.result} />
        </>}

        {P.key === "report" && <ReportPage d={d} setData={setData} call={call} Err={Err} busy={!!busy} ev={ev} Demo={Demo} G={G} PendingOf={PendingOf} />}

        <Err at="next" /><Err at="rm" />
        <div className="row" style={{ justifyContent: "space-between", borderTop: "1px solid #EFE6D6", paddingTop: 12 }}>
          <button className="btn ghost" disabled={i === 0} onClick={back}>Back</button>
          {i < pages.length - 1 && <button className="btn" disabled={!done[P.key] || !!busy} onClick={next}>{done[P.key] ? "Next" : "Finish this step first"}</button>}
        </div>
      </div>

      {!approved && !closed && <StopDeal call={call} Err={Err} />}
      {d.status === "stopped" && <div className="card err">This deal was stopped. The jewellery was returned to the customer.</div>}
      <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setMore(!more)}>{more ? "Hide" : "Show"} all photos and history</button>
      {more && <><div className="card stack"><h3 style={{ margin: 0 }}>All photos and documents</h3><Gallery files={[...d.files, ...d.customerFiles]} /></div>
        <div className="card stack"><h3 style={{ margin: 0 }}>History</h3><Timeline events={d.events} /></div></>}
    </div>
  </>;
}

const KIND_NAME: Record<string, string> = { bill: "Old bill", bis: "BIS CARE screenshot", weight: "Scale photo", less: "Stones / dirt weight", photo: "Photo", video: "Video", scale: "Mat photo", view: "Mat photo (height)", report: "Test report", machine_video: "Machine video", test_photo: "Test photo", voice: "Voice note", after: "Weight after the lab", melt: "Melting photo", release_weight: "Weight at release", release_photo: "Photo at release" };
const testName = (t: any) => t.measuredBy === "hallmark" ? `${t.method === "simulated" ? "SIMULATED " : ""}hallmark record, HUID ${t.huid}` : t.measuredBy === "self" && t.method === "simulated" ? `SIMULATED shop check, ${t.technique}` : t.method === "self" ? `shop check, ${t.technique}, voice verdict` : t.method === "simulated" ? `SIMULATED ${t.measuredBy === "machine" ? "machine" : "lab"} reading` : t.measuredBy === "machine" ? "machine" : `lab${t.lab ? `, ${t.lab}` : ""}`;

function Pieces({ d, locked, call, busy, Err }: any) {
  const [kind, setKind] = useState("ring");
  const arts: any[] = d.data.articles;
  return <div className="stack">
    {arts.map(a => <div key={a.id} className="row" style={{ justifyContent: "space-between" }}>
      <b>{a.label}</b>
      {!locked && arts.length > 1 && <button className="btn sm ghost" disabled={busy} onClick={() => confirm(`Take ${a.label} out of this deal?`) && call("rmart", `/articles/${a.id}/remove`, {})}>Take out</button>}
    </div>)}
    {!locked && <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
      <select className="in" style={{ maxWidth: 180 }} value={kind} onChange={e => setKind(e.target.value)}>{KINDS.map(k => <option key={k}>{k}</option>)}</select>
      <button className="btn sm" disabled={busy} onClick={() => call("add", "/articles", { kind })}>Add jewellery</button>
    </div>}
    <Err at="add" /><Err at="rmart" />
  </div>;
}

// One piece's purity checks: a list of checks done, "use this one for the bill", and one method per page.
function Purity({ d, a, locked, busy, ev, call, Err, Demo, setData, G }: any) {
  const tests: any[] = a.tests ?? [];
  const [mode, setMode] = useState<"" | "choose" | "lab" | "machine" | "self" | "hallmark">(tests.length ? "" : "choose");
  const [self, setSelf] = useState({ technique: "" });
  const V = a.voiceVerdict;
  const [meltAsk, setMeltAsk] = useState(false);
  const loan = d.mode === "pledge";
  useEffect(() => { if (!tests.length && !locked) setMode("choose"); }, [tests.length, locked]);
  // a new lab result was saved: back to the list of checks
  const [seen, setSeen] = useState(tests.length);
  useEffect(() => { if (tests.length > seen && (mode === "lab" || mode === "hallmark")) setMode(""); setSeen(tests.length); }, [tests.length]);
  const finish = async (p: Promise<boolean>) => { if (await p) setMode(""); };
  return <div className="stack">
    {tests.length > 0 && <div className="stack" style={{ gap: 6 }}>
      {tests.map(t => <div key={t.id} className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap", padding: 8, borderRadius: 8, background: a.test?.id === t.id ? "#F3EAD6" : "transparent" }}>
        <div className="small"><b>{(Number(t.purityBp) / 100).toFixed(2)}%</b> · {testName(t)}{t.reportNo ? ` · report ${t.reportNo}` : ""}{t.sampleType ? ` · sample ${t.sampleType}` : ""}
          {t.transcript && <div className="tiny">Jeweller's voice verdict: "{t.transcript}"</div>}
          {t.note && <div className="tiny" style={{ color: "#8A5A00" }}>{t.note}</div>}
          {t.checks?.map((c: any) => <div key={c.text} className="tiny" style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}>{c.text}</div>)}
          {t.afterCheck && <div className="tiny" style={{ color: t.afterCheck.ok ? "var(--fair)" : "var(--unfair)" }}>Back from the lab at {t.afterCheck.grams} g ({t.afterCheck.diffMg} g difference){t.afterCheck.ok ? "" : ": does not match"}</div>}
          {t.sentOut && !t.afterCheck && <div className="tiny" style={{ color: "var(--unfair)" }}>Weigh it again now that it is back from the lab.</div>}
        </div>
        {a.test?.id === t.id ? <span className="badge green">Used for the bill</span> : !locked && <button className="btn sm ghost" disabled={busy} onClick={() => call("choose", "/choose-test", { articleId: a.id, testId: t.id })}>Use this one</button>}
      </div>)}
      {tests.length > 1 && <div className="tiny muted">All checks stay on the report; only the one marked "Used for the bill" is used in the calculation.</div>}
    </div>}

    {!locked && mode === "" && <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => setMode("choose")}>{tests.length ? "Check again another way" : "Check purity"}</button>}

    {!locked && mode === "choose" && <div className="stack">
      <b className="small">How will you check it?</b>
      <div className="grid2">
        <button className="card flat stack" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setMode("self")}><b>Shop check (your voice verdict)</b><span className="small muted">Touchstone or acid in your shop. Say the purity you found in a voice note; it is filled in from your voice and the recording is saved for you and the customer. About ±2%.</span></button>
        <button className="card flat stack" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setMode("hallmark")}><b>Hallmark record (HUID / BIS CARE)</b><span className="small muted">For a hallmarked piece: the purity on its BIS CARE result is used, labelled as hallmark.</span></button>
        <button className="card flat stack" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setMode("lab")}><b>Lab report</b><span className="small muted">Upload a photo of the lab's report; every field is read and checked automatically.</span></button>
        <button className="card flat stack" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setMode("machine")}><b>Machine in the shop</b><span className="small muted">Photo of the karat meter's result and a short video.</span></button>
      </div>
      {tests.length > 0 && <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setMode("")}>Cancel</button>}
    </div>}

    {!locked && mode === "self" && <div className="stack">
      <b className="small">Shop check: your voice verdict</b>
      <div className="small">Record a voice note saying how you checked and the purity you found, for example: <i>"Kasauti par check kiya, 22 carat, 91.6 percent."</i> The purity is taken from your voice; nobody types it. The recording is saved and the customer gets it with the report.</div>
      <div className="row wrap" style={{ gap: 8 }}>
        <VoiceNote label={V ? "Record again" : "Record voice verdict"} disabled={busy} onData={u => ev(a, "voice", u)} />
        <Demo art={a} kind="voice" label="Voice verdict" clip="audio/wav" />
      </div>
      {V ? <div className="card flat stack" style={{ gap: 4, borderColor: "var(--fair)" }}>
        <div className="small">Heard: <i>"{V.transcript}"</i>{String(V.source).startsWith("SIMULATED") ? <b style={{ color: "var(--unfair)" }}> (SIMULATED)</b> : ""}</div>
        <div><b>Purity from your voice: {(Number(V.purityBp) / 100).toFixed(2)}%</b>{V.karat ? <span className="small muted"> ({V.karat} carat)</span> : null}</div>
        <div className="tiny muted">Wrong? Remove the voice note below and record again.</div>
      </div> : <div className="tiny muted">No voice verdict yet.</div>}
      <Field label="How you checked"><select className="in" value={self.technique || V?.technique || "touchstone"} onChange={e => setSelf({ technique: e.target.value })}><option value="touchstone">Touchstone (kasauti)</option><option value="acid">Acid</option>{!loan && <option value="melt">Melting</option>}</select></Field>
      {(self.technique || V?.technique) === "melt" && !a.meltApproved && <MeltConsent d={d} a={a} setData={setData} ask={meltAsk} setAsk={setMeltAsk} />}
      <div className="row" style={{ gap: 8 }}><button className="btn" disabled={busy || !V} onClick={() => finish(call("self", "/self-test", { articleId: a.id, technique: self.technique || V?.technique || "touchstone" }))}>Save this verdict</button><button className="btn ghost sm" onClick={() => setMode(tests.length ? "" : "choose")}>Cancel</button></div>
      <G art={a} only={["test_photo", "voice"]} />
    </div>}

    {!locked && mode === "hallmark" && <div className="stack">
      <b className="small">Hallmark record (HUID / BIS CARE)</b>
      {a.huid ? <>
        <div className="small">HUID <b>{a.huid.huid}</b> · purity on BIS CARE: <b>{a.huid.purity ?? "not read"}</b> · {a.huid.grossWeightG ? `${a.huid.grossWeightG} g` : "weight not given"} · hallmarked {a.huid.hallmarkDate ?? "?"}{String(a.huid.source).startsWith("SIMULATED") ? <b style={{ color: "var(--unfair)" }}> (SIMULATED)</b> : ""}</div>
        <div className="tiny muted">A hallmark shows the grade when the piece was marked; wear and repairs can lower it.</div>
        <div className="row" style={{ gap: 8 }}><button className="btn" disabled={busy} onClick={() => finish(call("hallmark", "/hallmark-test", { articleId: a.id }))}>Use the hallmark purity</button><button className="btn ghost sm" onClick={() => setMode(tests.length ? "" : "choose")}>Cancel</button></div>
      </> : <>
        <div className="small">Upload the BIS CARE app's result screen for this piece's HUID.</div>
        <div className="row wrap" style={{ gap: 8 }}><Pick label="BIS CARE screenshot" max={2400} disabled={busy} onData={(u: string) => ev(a, "bis", u)} /><Demo art={a} kind="bis" label="BIS CARE reading" /></div>
        <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setMode(tests.length ? "" : "choose")}>Cancel</button>
      </>}
      <Err at="hallmark" />
    </div>}

    {!locked && mode === "machine" && <div className="stack">
      <b className="small">Machine in the shop</b>
      <div className="row wrap" style={{ gap: 8 }}>
        <Pick label="Photo of machine result" disabled={busy} onData={(u: string) => finish(ev(a, "report", u, { method: "machine" }))} /><Demo art={a} kind="report" label="Machine reading" extra={{ method: "machine" }} />
        <Pick label="Video of the check" accept="video/*" ghost disabled={busy} onData={(u: string) => ev(a, "machine_video", u)} /><Demo art={a} kind="machine_video" label="Machine video" clip="video/webm" />
      </div>
      <div className="tiny">{a.counts.machineVideo ? "Video added" : "Video needed"}</div>
      <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setMode(tests.length ? "" : "choose")}>Done</button>
      <G art={a} only={["machine_video"]} />
    </div>}

    {!locked && mode === "lab" && <div className="stack">
      <b className="small">Lab report</b>
      <div className="row wrap" style={{ gap: 6 }}>
        <button className={`chip${!a.sentOut ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { articleId: a.id, sentOut: false })}>Lab came to the shop / tested here</button>
        <button className={`chip${a.sentOut && a.sentBy === "shop" ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { articleId: a.id, sentOut: true, sentBy: "shop" })}>Shop sent it to the lab</button>
        <button className={`chip${a.sentOut && a.sentBy === "customer" ? " on" : ""}`} disabled={busy} onClick={() => call("sent", "/sent-out", { articleId: a.id, sentOut: true, sentBy: "customer" })}>Customer took it to the lab</button>
      </div>
      {!loan && !a.meltApproved && <div className="tiny muted">Will the lab melt it (RAWA / DHELA sample)? Then the customer must agree to melting first.</div>}
      {!loan && !a.meltApproved && <MeltConsent d={d} a={a} setData={setData} ask={meltAsk} setAsk={setMeltAsk} />}
      <div className="row wrap" style={{ gap: 8 }}>
        <Pick label="Photo of lab report" max={2400} disabled={busy} onData={(u: string) => finish(ev(a, "report", u, { method: "lab" }))} /><Demo art={a} kind="report" label="Lab report" extra={{ method: "lab" }} />
        {d.isDemo && a.meltApproved && <Demo art={a} kind="report" label="RAWA lab report" extra={{ method: "lab", simulatedSample: "RAWA" }} />}
      </div>
      <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setMode(tests.length ? "" : "choose")}>Cancel</button>
    </div>}

    {!locked && tests.some(t => t.sentOut && !t.afterCheck) && <div className="row wrap" style={{ gap: 8 }}>
      <Pick label="Weight now it is back from the lab" ghost disabled={busy} onData={(u: string) => ev(a, "after", u)} /><Demo art={a} kind="after" label="Weight after test" />
    </div>}
    <Err at="self" /><Err at="report" /><Err at="after" /><Err at="machine_video" /><Err at="test_photo" /><Err at="voice" /><Err at="sent" /><Err at="choose" />
    {mode === "" && <G art={a} only={["report", "machine_video", "test_photo", "voice", "after"]} />}
  </div>;
}

function MeltConsent({ d, a, setData, ask, setAsk }: any) {
  return !ask ? <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setAsk(true)}>It will be melted: ask the customer</button>
    : <OtpBox deal={d} purpose="melt" articleIds={[a.id]} ready={!d.paused} setData={setData} />;
}

function NewItem({ d, call, Err, locked }: any) {
  const N = d.data.newItem;
  const [f, setF] = useState({ name: N?.name ?? "", netG: N ? (Number(N.netMg) / 1000).toFixed(3) : "", purityBp: N?.purityBp ?? "9160", makingPct: N ? (Number(N.makingBp) / 100).toFixed(2) : "12", huid: N?.huid ?? "" });
  const table = d.data.rates.table;
  return <div className="stack">
    <b className="small">New jewellery</b>
    <div className="grid3">
      <Field label="Item"><input className="in" disabled={locked} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Net weight (g)"><input className="in" disabled={locked} inputMode="decimal" value={f.netG} onChange={e => setF({ ...f, netG: e.target.value })} /></Field>
      <Field label="Karat"><select className="in" disabled={locked} value={f.purityBp} onChange={e => setF({ ...f, purityBp: e.target.value })}>{GRADES.filter(([v]) => table[v]).map(([v, l]) => <option key={v} value={v}>{l} · {inr(Number(table[v].sell) / 100, 0)}/g</option>)}</select></Field>
      <Field label="Making (%)"><input className="in" disabled={locked} inputMode="decimal" value={f.makingPct} onChange={e => setF({ ...f, makingPct: e.target.value })} /></Field>
      <Field label="HUID (if hallmarked)"><input className="in" disabled={locked} value={f.huid} onChange={e => setF({ ...f, huid: e.target.value.toUpperCase() })} /></Field>
    </div>
    {!locked && <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => call("new", "/new-item", f)}>{N ? "Update new jewellery" : "Add new jewellery"}</button>}
    <Err at="new" />
  </div>;
}

function LoanAmount({ d, call, Err, locked }: any) {
  const [amt, setAmt] = useState(d.data.requestedPaise ? (Number(d.data.requestedPaise) / 100).toFixed(2) : "");
  return <div className="stack">
    <div className="small muted">Term: {d.data.loanMonths} months. Leave empty for the most the shop lends.</div>
    <div className="row" style={{ gap: 8 }}><input className="in" disabled={locked} inputMode="decimal" placeholder="Full amount" value={amt} onChange={e => setAmt(e.target.value)} />
      {!locked && <button className="btn" onClick={() => call("amt", "/loan-amount", { amount: amt })}>Save</button>}</div>
    <Err at="amt" />
  </div>;
}

function ReportPage({ d, setData, call, Err, busy, ev, Demo, G, PendingOf }: any) {
  const D = d.data, loan = d.mode === "pledge";
  if (!D.otp2At) return <div className="small muted">The report is ready after the final OK.</div>;
  const reportUrl = `${location.origin}/d/${d.id}?k=${d.viewKey}`;
  return <div className="stack">
    <div className="row wrap" style={{ gap: 8 }}>
      <a className="btn sm" href={reportUrl} target="_blank" rel="noreferrer">Open report</a>
      <ReceiptButtons d={d} reportUrl={reportUrl} />
      {d.copilot && <a className="btn sm ghost" href={`https://wa.me/91${d.copilot.phone}?text=${encodeURIComponent(`Final report for ${d.customer.name}: ${location.origin}/d/${d.id}?k=${d.copilotKey}`)}`} target="_blank" rel="noreferrer">Send to {d.copilot.name}</a>}
    </div>
    {!loan && d.status === "approved" && <>
      <div className="small muted">The pieces are now in Stock as "old gold to melt". Melting photos are optional.</div>
      {D.articles.map((a: any) => <div key={a.id} className="row wrap" style={{ gap: 8, alignItems: "center" }}><b className="small">{a.label}</b><Pick label="Melting photo" ghost disabled={busy} onData={(u: string) => ev(a, "melt", u)} /><Demo art={a} kind="melt" label="Melting photo" /><G art={a} only={["melt"]} /><PendingOf art={a} /></div>)}
      <button className="btn sm" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={() => call("close", "/close", {})}>Close deal</button><Err at="close" /><Err at="melt" />
    </>}
    {loan && <LoanAfter d={d} setData={setData} ev={ev} Demo={Demo} G={G} busy={busy} Err={Err} PendingOf={PendingOf} />}
  </div>;
}

function LoanAfter({ d, setData, ev, Demo, G, busy, Err, PendingOf }: any) {
  const { data: loans } = useLoad(() => shopApi<any[]>("/shop/loans"), [d.status]);
  const loan = loans?.find(l => l.dealId === d.id);
  const arts: any[] = d.data.articles;
  const ready = arts.every(a => a.releaseCheck?.ok) && arts.some(a => a.counts.releasePhotos > 0);
  return <div className="stack">
    {loan && <div className="small">Loan {inr(loan.principal)} · owes now <b>{inr(loan.owed.total)}</b> · <a href={`/loans/${loan.id}`} onClick={e => { e.preventDefault(); go(`/loans/${loan.id}`); }}>payments</a></div>}
    {d.status === "pledged" && <>
      <b className="small">Give the jewellery back (after full payment)</b>
      {arts.map(a => <div key={a.id} className="card flat stack"><b>{a.label}</b>
        {a.releaseCheck && <div className="small" style={{ color: a.releaseCheck.ok ? "var(--fair)" : "var(--unfair)" }}>Weighed now {a.releaseCheck.grams} g ({a.releaseCheck.diffMg} g difference): {a.releaseCheck.ok ? "same as pledged" : "not the same as pledged"}</div>}
        <div className="row wrap" style={{ gap: 8 }}>
          <Pick label="Weight now" disabled={busy} onData={(u: string) => ev(a, "release_weight", u)} /><Demo art={a} kind="release_weight" label="Weight at release" />
          <Pick label="Photo now" ghost disabled={busy} onData={(u: string) => ev(a, "release_photo", u)} /><Demo art={a} kind="release_photo" label="Release photo" />
        </div>
        <G art={a} only={["release_weight", "release_photo"]} />
        <PendingOf art={a} />
      </div>)}
      <Err at="release_weight" /><Err at="release_photo" />
      <OtpBox deal={d} purpose="release" ready={ready} setData={setData} />
    </>}
    {d.status === "released" && <div className="small" style={{ color: "var(--fair)" }}>Given back to the customer.</div>}
  </div>;
}

function StopDeal({ call, Err }: any) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState("");
  return <div className="stack">
    {!open ? <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>Customer does not agree? Stop the deal</button> : <div className="row" style={{ gap: 8 }}>
      <input className="in" placeholder="Why (customer disagreed, wants it back...)" value={reason} onChange={e => setReason(e.target.value)} />
      <button className="btn ghost" onClick={() => reason.trim() && confirm("Stop this deal and return the jewellery?") && call("stop", "/stop", { reason })}>Stop deal</button></div>}
    <Err at="stop" />
  </div>;
}

// Messages the customer sent from the customer app ("something looks wrong"). Replying changes nothing in the record.
function CustomerMessages({ d, reload }: { d: any; reload: () => void }) {
  const [reply, setReply] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const send = async (id: string) => {
    setErr(null);
    try { await shopApi(`/shop/concerns/${id}/reply`, { body: { reply: reply[id] ?? "" } }); setReply({ ...reply, [id]: "" }); reload(); }
    catch (e: any) { setErr(e.message); }
  };
  const open = d.concerns.filter((k: any) => !k.reply).length;
  return <div className="card stack" style={{ borderColor: open ? "var(--unfair)" : undefined }}>
    <b>Customer says something looks wrong{open ? ` (${open} waiting for your reply)` : ""}</b>
    {d.concerns.map((k: any) => <div key={k.id} className="small stack" style={{ gap: 4, borderBottom: "1px dashed #E5D9C3", paddingBottom: 6 }}>
      <div><b>{k.by}</b> <span className="tiny muted">{new Date(k.at).toLocaleString("en-IN")}</span>: {k.message}{k.fileId ? <> · <a href={d.files.find((f: any) => f.id === k.fileId)?.url} target="_blank" rel="noreferrer">see the file</a></> : ""}</div>
      {k.reply ? <div><b>You replied</b>: {k.reply}</div> : <div className="row" style={{ gap: 8 }}>
        <input className="in" placeholder="Reply to the customer" value={reply[k.id] ?? ""} onChange={e => setReply({ ...reply, [k.id]: e.target.value })} />
        <button className="btn sm" onClick={() => send(k.id)}>Reply</button>
      </div>}
    </div>)}
    <div className="tiny muted">If something was uploaded wrongly, the customer must allow the change by OTP on that step. Every message and reply stays in the history.</div>
    {err && <div className="err">{err}</div>}
  </div>;
}

// The receipt as a picture: on a phone it goes into the Share menu (choose WhatsApp); on a laptop it downloads and WhatsApp Web opens.
function ReceiptButtons({ d, reportUrl }: { d: any; reportUrl: string }) {
  const [img, setImg] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const send = async () => {
    setNote(null);
    try {
      const how = await shareReceipt(d, reportUrl, d.customer.phone);
      setNote(how === "downloaded" ? "Receipt image downloaded and WhatsApp opened: attach the image in the chat with the customer." : how === "shared" ? "Receipt shared." : null);
    } catch (e: any) { setNote(`Could not make the receipt: ${e.message}`); }
  };
  return <>
    <button className="btn sm" onClick={send}>Send receipt on WhatsApp</button>
    <button className="btn sm ghost" onClick={async () => setImg(img ? null : (await receiptCanvas(d, reportUrl)).toDataURL("image/png"))}>{img ? "Hide receipt" : "See receipt"}</button>
    {note && <div className="small" style={{ flexBasis: "100%" }}>{note}</div>}
    {img && <img src={img} alt="Receipt" style={{ flexBasis: "100%", maxWidth: 420, border: "1px solid #E5D9C3", borderRadius: 8 }} />}
  </>;
}
