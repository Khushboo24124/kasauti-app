// One gold loan: what is owed today, payments (interest first, then principal), release or default.
import { useState } from "react";
import { Header, Field } from "../../components/layout";
import { Back, Msg } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { go } from "../../lib/router";
import { inr, when } from "../../lib/format";

export function LoanPage({ id }: { id: string }) {
  const { data: l, err, setData } = useLoad(() => shopApi<any>(`/shop/loans/${id}`), [id]);
  const [pay, setPay] = useState({ amount: "", mode: "upi", note: "" });
  const [notice, setNotice] = useState("");
  const [msg, setMsg] = useState<{ at: string; text: string; bad?: boolean } | null>(null);
  const post = async (at: string, path: string, body: unknown) => {
    setMsg(null);
    try { setData(await shopApi(`/shop/loans/${id}${path}`, { body })); setMsg({ at, text: "Saved" }); return true; }
    catch (e: any) { setMsg({ at, text: e.message, bad: true }); return false; }
  };
  const M = ({ at }: { at: string }) => msg?.at === at ? <Msg text={msg.text} bad={msg.bad} /> : null;
  return <>
    <Header sub="Gold loan" right={<Back onClick={() => go("/customers/loans")} label="Gold lender" />} />
    <div className="page">
      {err && <div className="err">{err}</div>}
      {l && <>
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div><h2 className="serif" style={{ marginBottom: 2 }}>{l.customer} · {l.item}</h2>
            <div className="tiny muted">Started {new Date(l.startedAt).toLocaleDateString("en-IN")} · {l.termMonths} months · due {new Date(l.dueAt).toLocaleDateString("en-IN")} · {l.interestPctMonth}% a month</div></div>
          <span className={l.status !== "active" ? "badge green" : l.overdue ? "badge red" : "badge"}>{l.status !== "active" ? l.status : l.overdue ? "Overdue" : "Active"}</span>
        </div>
        <div className="stats">
          <div className="stat"><span>Loan given</span><b>{inr(l.principal, 0)}</b></div>
          <div className="stat"><span>Principal left</span><b>{inr(l.owed.principal, 0)}</b></div>
          <div className="stat"><span>Interest due today</span><b>{inr(l.owed.interest, 0)}</b></div>
          <div className="stat"><span>Total to close today</span><b>{inr(l.owed.total, 0)}</b></div>
        </div>
        <div className="tiny muted">Interest is counted by the day (at least one month for the first period). A payment clears interest due first, then principal. Paid so far: interest {inr(l.owed.interestPaid)}, principal {inr(l.owed.principalPaid)}.</div>
        <div className="row" style={{ gap: 8 }}><button className="btn sm ghost" onClick={() => go(`/deals/${l.dealId}`)}>Pledge record and release</button></div>

        {l.status === "active" && <div className="card stack">
          <h3 style={{ margin: 0 }}>Record a payment</h3>
          <div className="grid3">
            <Field label="Amount (₹)"><input className="in" inputMode="decimal" value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} /></Field>
            <Field label="Paid by"><select className="in" value={pay.mode} onChange={e => setPay({ ...pay, mode: e.target.value })}><option value="upi">UPI</option><option value="bank">Bank</option><option value="cash">Cash</option></select></Field>
            <Field label="Note"><input className="in" value={pay.note} onChange={e => setPay({ ...pay, note: e.target.value })} /></Field>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" onClick={async () => { if (await post("pay", "/payments", pay)) setPay({ ...pay, amount: "", note: "" }); }}>Save payment</button>
            <button className="btn ghost sm" onClick={() => setPay({ ...pay, amount: l.owed.total })}>Fill full amount</button>
          </div>
          <M at="pay" />
        </div>}

        <div className="card">
          <h3 style={{ margin: "0 0 4px" }}>Payments</h3>
          {l.payments.length === 0 && <div className="small muted">None yet.</div>}
          {l.payments.map((p: any, i: number) => <div key={i} className="kv"><span className="small">{when(p.at)} · {p.mode}{p.note ? ` · ${p.note}` : ""}</span><b>{inr(p.amount)}</b></div>)}
        </div>

        {l.status === "active" && <div className="card stack">
          <h3 style={{ margin: 0 }}>Default</h3>
          {!l.overdue ? <div className="small muted">Only after the due date ({new Date(l.dueAt).toLocaleDateString("en-IN")}), and only after the customer has been given notice.</div> : <>
            <div className="small muted">Record how and when the customer was given notice. The piece then moves to the shop's old gold. Follow your state's money-lending / pawnbroker rules for the sale: any amount above what is owed belongs to the customer.</div>
            <Field label="Notice given"><input className="in" placeholder="e.g. Registered letter on 2 Jan, WhatsApp on 5 Jan" value={notice} onChange={e => setNotice(e.target.value)} /></Field>
            <button className="btn ghost" onClick={() => confirm("Mark this loan as defaulted?") && post("def", "/default", { notice })}>Mark defaulted</button>
          </>}
          <M at="def" />
        </div>}
      </>}
    </div>
  </>;
}
