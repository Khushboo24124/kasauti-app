// Customers section: all customers, plus the two sub-sections Old gold exchange and Gold lender (girvi).
import { useState } from "react";
import { Header, Field } from "../../components/layout";
import { Tabs, Msg } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { go } from "../../lib/router";
import { inr, when } from "../../lib/format";
import { MODE_LABEL, STATUS_LABEL, statusBadge } from "./labels";

type Tab = "all" | "exchange" | "loans";
export function Customers({ tab }: { tab: Tab }) {
  return <>
    <Header sub="Customers" />
    <div className="page">
      <Tabs value={tab} onChange={t => go(t === "all" ? "/customers" : `/customers/${t}`)} options={[["all", "All customers"], ["exchange", "Old gold exchange"], ["loans", "Gold lender (girvi)"]]} />
      {tab === "all" ? <AllCustomers /> : tab === "exchange" ? <ExchangeDeals /> : <LoanBook />}
    </div>
  </>;
}

function AllCustomers() {
  const [q, setQ] = useState("");
  const { data, err, reload } = useLoad(() => shopApi<any[]>(`/shop/customers?q=${encodeURIComponent(q)}`), [q]);
  const [open, setOpen] = useState(false);
  return <>
    <div className="row" style={{ gap: 8 }}>
      <input className="in" placeholder="Search by name or mobile" value={q} onChange={e => setQ(e.target.value)} />
      <button className="btn" onClick={() => setOpen(!open)}>{open ? "Close" : "New customer"}</button>
    </div>
    {open && <NewCustomer onDone={id => { setOpen(false); reload(); go(`/customers/${id}`); }} />}
    {err && <div className="err">{err}</div>}
    <div className="card">
      {data?.length === 0 && <div className="muted small">No customers yet.</div>}
      {data?.map(c => <div key={c.id} className="list-item" onClick={() => go(`/customers/${c.id}`)}>
        <div><b>{c.name}</b><div className="tiny muted">{c.phone} · {c.address}</div></div>
        <div className="row" style={{ gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {!c.idOnFile && <span className="badge warn">No ID on file</span>}
          {c.activeLoans > 0 && <span className="badge">{c.activeLoans} active loan{c.activeLoans > 1 ? "s" : ""}</span>}
          <span className="tiny muted">{c.deals} deal{c.deals === 1 ? "" : "s"}</span>
        </div>
      </div>)}
    </div>
  </>;
}

export function NewCustomer({ onDone }: { onDone: (id: string) => void }) {
  const [f, setF] = useState({ name: "", phone: "", address: "" });
  const [e, setE] = useState<{ text: string; field?: string } | null>(null);
  const save = async () => {
    setE(null);
    try { const r = await shopApi<{ id: string }>("/shop/customers", { body: f }); onDone(r.id); }
    catch (x: any) { setE({ text: x.message, field: x.field }); }
  };
  return <div className="card stack">
    <h3 style={{ margin: 0 }}>New customer</h3>
    <div className="small muted">Aadhaar / PAN and the old bill are added on the profile. They are optional for an exchange, and required for an old gold sale or a gold loan.</div>
    <div className="grid2">
      <Field label="Name" error={e?.field === "name" ? e.text : null}><input className="in" value={f.name} onChange={x => setF({ ...f, name: x.target.value })} /></Field>
      <Field label="Mobile (10 digits)" error={e?.field === "phone" ? e.text : null}><input className="in" inputMode="tel" value={f.phone} onChange={x => setF({ ...f, phone: x.target.value })} /></Field>
    </div>
    <Field label="Address" error={e?.field === "address" ? e.text : null}><input className="in" value={f.address} onChange={x => setF({ ...f, address: x.target.value })} /></Field>
    {e && !e.field && <Msg text={e.text} bad />}
    <button className="btn" onClick={save}>Save customer</button>
  </div>;
}

function ExchangeDeals() {
  const { data, err } = useLoad(() => shopApi<any[]>("/shop/deals"));
  const list = data?.filter(d => d.section === "exchange");
  return <div className="card">
    {err && <div className="err">{err}</div>}
    <div className="small muted" style={{ marginBottom: 6 }}>Old gold sales and exchanges. Start a new one from the customer's profile.</div>
    {list?.length === 0 && <div className="muted small">None yet.</div>}
    {list?.map(d => <DealRow key={d.id} d={d} />)}
  </div>;
}

export function DealRow({ d }: { d: any }) {
  return <div className="list-item" onClick={() => go(`/deals/${d.id}`)}>
    <div><b>{d.customer ?? MODE_LABEL[d.mode]}</b><div className="tiny muted">{MODE_LABEL[d.mode]} · {d.item}{d.articles > 1 ? ` (${d.articles} pieces)` : ""}{d.huid ? ` · HUID ${d.huid}` : ""} · {when(d.createdAt ?? d.created_at)} · {d.id}</div></div>
    <div style={{ textAlign: "right" }}><span className={statusBadge(d.status, d.paused)}>{d.paused ? "Paused by co-pilot" : STATUS_LABEL[d.status]}</span>{d.amount && <div className="tiny">{inr(d.amount)}</div>}</div>
  </div>;
}

function LoanBook() {
  const loans = useLoad(() => shopApi<any[]>("/shop/loans"));
  const deals = useLoad(() => shopApi<any[]>("/shop/deals"));
  const open = deals.data?.filter(d => d.mode === "pledge" && !["pledged", "released", "stopped"].includes(d.status));
  const active = loans.data?.filter(l => l.status === "active") ?? [];
  const total = active.reduce((a, l) => a + Number(l.owed.total), 0);
  return <>
    <div className="stats">
      <div className="stat"><span>Active loans</span><b>{active.length}</b></div>
      <div className="stat"><span>Owed to the shop now</span><b>{inr(total, 0)}</b></div>
      <div className="stat"><span>Overdue</span><b style={{ color: active.some(l => l.overdue) ? "var(--unfair)" : undefined }}>{active.filter(l => l.overdue).length}</b></div>
    </div>
    {open && open.length > 0 && <div className="card"><h3 style={{ margin: "0 0 4px" }}>Being recorded</h3>{open.map(d => <DealRow key={d.id} d={d} />)}</div>}
    <div className="card">
      <h3 style={{ margin: "0 0 4px" }}>Loans</h3>
      {loans.err && <div className="err">{loans.err}</div>}
      {loans.data?.length === 0 && <div className="muted small">No gold loans yet. Start one from the customer's profile.</div>}
      {loans.data?.map(l => <div key={l.id} className="list-item" onClick={() => go(`/loans/${l.id}`)}>
        <div><b>{l.customer}</b><div className="tiny muted">{l.item} · {inr(l.principal)} at {l.interestPctMonth}% a month · due {new Date(l.dueAt).toLocaleDateString("en-IN")}</div></div>
        <div style={{ textAlign: "right" }}>
          <span className={l.status !== "active" ? "badge green" : l.overdue ? "badge red" : "badge"}>{l.status !== "active" ? l.status : l.overdue ? "Overdue" : "Active"}</span>
          {l.status === "active" && <div className="tiny">owes {inr(l.owed.total)}</div>}
        </div>
      </div>)}
    </div>
  </>;
}
