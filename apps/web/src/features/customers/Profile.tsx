// Customer profile: ID document (read for age and last 4 digits only), past deals and loans, and a new deal.
import { useState } from "react";
import { Header, Field } from "../../components/layout";
import { Back, Gallery, Msg, Pick } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { useShop } from "../../lib/shop";
import { go } from "../../lib/router";
import { inr } from "../../lib/format";
import { demoImage } from "../../lib/media";
import { DealRow } from "./Customers";
import { KINDS, MODE_LABEL } from "./labels";

export function Profile({ id }: { id: string }) {
  const { data: c, err, setData } = useLoad(() => shopApi<any>(`/shop/customers/${id}`), [id]);
  const shop = useShop();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [start, setStart] = useState<"sell" | "exchange" | "pledge" | null>(null);
  const idDoc = async (dataUrl: string, simulate = false) => {
    setBusy(true); setMsg(null);
    try { setData(await shopApi(`/shop/customers/${id}/id-document`, { body: { dataUrl, simulate } })); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  return <>
    <Header sub="Customer" right={<Back onClick={() => go("/customers")} label="All customers" />} />
    <div className="page">
      {err && <div className="err">{err}</div>}
      {c && <>
        <div><h2 className="serif" style={{ marginBottom: 2 }}>{c.name}</h2><div className="small muted">{c.phone} · {c.address}</div></div>

        <div className="card stack">
          <h3 style={{ margin: 0 }}>ID document (Aadhaar / PAN)</h3>
          {c.idDoc ? <div className="small">
            {c.idDoc.type.toUpperCase()} ending {c.idDoc.last4 ?? "?"} · born {c.idDoc.dob} · age {c.idDoc.age}
            {c.idDoc.minor && <div className="err">Under 18: old gold cannot be bought from, or pledged by, this customer.</div>}
          </div> : <div className="small" style={{ color: "#8A5A00" }}>Not on file. Optional in this prototype; without it the customer's age is not checked, and the report says so.</div>}
          <div className="tiny muted">Only the date of birth and the last 4 digits are kept as text. The photo is stored privately as evidence.</div>
          <div className="row wrap" style={{ gap: 8 }}>
            <Pick label={busy ? "Reading the ID..." : c.idDoc ? "Replace ID photo" : "Photo of ID"} max={2400} disabled={busy} onData={u => idDoc(u)} />
            {shop?.isDemo && <button className="btn sm ghost" disabled={busy} onClick={() => idDoc(demoImage("ID card"), true)}>Demo: SIMULATED ID reading</button>}
          </div>
          <Msg text={msg} bad />
          <Gallery files={c.files} onRemove={async f => { setMsg(null); try { setData(await shopApi(`/shop/customers/${id}/files/${f.id}/remove`, { body: {} })); } catch (e: any) { setMsg(e.message); } }} />
        </div>

        <div className="card stack">
          <h3 style={{ margin: 0 }}>Start</h3>
          <div className="row wrap" style={{ gap: 8 }}>
            {(["sell", "exchange", "pledge"] as const).map(m => <button key={m} className={`btn ${start === m ? "" : "ghost"}`} onClick={() => setStart(start === m ? null : m)}>{MODE_LABEL[m]}</button>)}
          </div>
          {start && <NewDeal customer={c} mode={start} />}
        </div>

        {c.loans.length > 0 && <div className="card">
          <h3 style={{ margin: "0 0 4px" }}>Gold loans</h3>
          {c.loans.map((l: any) => <div key={l.id} className="list-item" onClick={() => go(`/loans/${l.id}`)}>
            <div><b>{l.item}</b><div className="tiny muted">{inr(l.principal)} · due {new Date(l.dueAt).toLocaleDateString("en-IN")}</div></div>
            <span className={l.status === "active" ? "badge" : "badge green"}>{l.status}</span>
          </div>)}
        </div>}

        <div className="card">
          <h3 style={{ margin: "0 0 4px" }}>Deals</h3>
          {c.deals.length === 0 && <div className="muted small">None yet.</div>}
          {c.deals.map((d: any) => <DealRow key={d.id} d={{ ...d, customer: MODE_LABEL[d.mode] }} />)}
        </div>
      </>}
    </div>
  </>;
}

function NewDeal({ customer, mode }: { customer: any; mode: "sell" | "exchange" | "pledge" }) {
  const [f, setF] = useState({ itemKind: "bangle", otpChannel: "whatsapp", loanMonths: "6" });
  const [cp, setCp] = useState({ on: false, name: "", phone: "", relation: "" });
  const [e, setE] = useState<{ text: string; field?: string } | null>(null);
  const docsNeeded = mode === "pledge";
  const start = async () => {
    setE(null);
    try {
      const r = await shopApi<{ id: string }>("/shop/deals", { body: { customerId: customer.id, mode, ...f, copilot: cp.on ? { name: cp.name, phone: cp.phone, relation: cp.relation } : undefined } });
      go(`/deals/${r.id}`);
    } catch (x: any) { setE({ text: x.message, field: x.field }); }
  };
  return <div className="stack">
    {!customer.idDoc && <div className="sim-banner">No ID on file: the deal can go on, but the customer's age (18+) is not checked and the report will say so.</div>}
    {docsNeeded && <div className="tiny muted">A gold loan also needs the old bill of each piece; it is read inside the deal.</div>}
    <div className="grid3">
      <Field label="Item"><select className="in" value={f.itemKind} onChange={x => setF({ ...f, itemKind: x.target.value })}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></Field>
      <Field label="Send OTPs by"><select className="in" value={f.otpChannel} onChange={x => setF({ ...f, otpChannel: x.target.value })}><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option></select></Field>
      {mode === "pledge" && <Field label="Loan term (months)"><input className="in" inputMode="numeric" value={f.loanMonths} onChange={x => setF({ ...f, loanMonths: x.target.value })} /></Field>}
    </div>
    <label className="small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <input type="checkbox" checked={cp.on} onChange={x => setCp({ ...cp, on: x.target.checked })} /> Add a family co-pilot
    </label>
    {cp.on ? <div className="card flat stack">
      <div className="small muted">The family member gets 2 WhatsApp messages with the steps (at the first OTP and at the final OTP) and the final report. Either the customer or the family member can pause or approve.</div>
      <div className="grid3">
        <Field label="Family member's name" error={e?.field === "copilotName" ? e.text : null}><input className="in" value={cp.name} onChange={x => setCp({ ...cp, name: x.target.value })} /></Field>
        <Field label="WhatsApp number" error={e?.field === "copilotPhone" ? e.text : null}><input className="in" inputMode="tel" value={cp.phone} onChange={x => setCp({ ...cp, phone: x.target.value })} /></Field>
        <Field label="Relation"><input className="in" placeholder="son, daughter..." value={cp.relation} onChange={x => setCp({ ...cp, relation: x.target.value })} /></Field>
      </div>
    </div> : <div className="tiny muted">Customer only: OTPs and the final report go to the customer.</div>}
    {e && !["copilotName", "copilotPhone"].includes(e.field ?? "") && <Msg text={e.text} bad />}
    <div className="tiny muted">More pieces can be added inside the deal, before the consent to test.</div>
    <button className="btn gold" onClick={start}>Start {MODE_LABEL[mode].toLowerCase()}</button>
  </div>;
}
