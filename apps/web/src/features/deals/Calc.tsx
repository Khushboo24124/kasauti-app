// The calculation as the customer sees it on the report: each piece on its own, then the totals.
import { inr } from "../../lib/format";

const money = (s: string) => Number(s) < 0 ? `− ${inr(Math.abs(Number(s)))}` : inr(s);
export function Calc({ r }: { r: any }) {
  if (!r) return null;
  const loan = !!r.loan;
  return <div className="card flat">
    {r.simulated?.length > 0 && <div className="sim-banner" style={{ marginBottom: 8 }}>SIMULATED readings used: {r.simulated.join(", ")}. Demo only, not a real result.</div>}
    <div className="tiny muted">Rates fixed when the deal started{r.rateSetAt ? ` (set ${new Date(r.rateSetAt).toLocaleString("en-IN")})` : ""}</div>
    {r.articles.map((a: any) => <div key={a.id} style={{ borderBottom: "1px dashed #E5D9C3", padding: "6px 0" }}>
      <div className="small"><b>{a.label}</b>{a.huid ? ` · HUID ${a.huid}` : ""} · {a.netMg} g net · {a.purity}% by {a.evidence}</div>
      {a.evidenceNote && <div className="tiny" style={{ color: "#8A5A00" }}>{a.evidenceNote}</div>}
      {a.claim && <div className="tiny" style={{ color: a.claim.lowerBy ? "var(--unfair)" : "var(--fair)" }}>
        Old bill from {a.claim.shop ?? "the original shop"}{a.claim.date ? ` (${a.claim.date})` : ""} claimed {a.claim.karat} ({a.claim.claimed}%); the test found {a.claim.tested}%.
        {a.claim.lowerBy ? ` ${a.claim.lowerBy} points lower than the bill: the shortfall comes from the original seller, not this shop.` : " Matches or exceeds the bill."}
      </div>}
      {a.reportChecks?.filter((c: any) => !c.ok).map((c: any) => <div key={c.text} className="tiny" style={{ color: "var(--unfair)" }}>Report check: {c.text}</div>)}
      {loan ? <div className="kv"><span className="small">Gold value at ₹{a.rate}/g ({a.basis})</span><b>{inr(a.gold)}</b></div> : <>
        {a.lines.map((l: any) => <div key={l.key} className="kv"><span className="small">{l.label}</span><b>{money(l.amount)}</b></div>)}
        <div className="kv"><span className="small"><b>Value of this piece</b> ({a.payoutOfGold}% of gold value)</span><b>{inr(a.payout)}</b></div>
      </>}
    </div>)}
    {!loan && r.articles.length > 1 && <div className="kv"><span><b>All old gold together</b></span><b>{inr(r.old.payout)}</b></div>}
    {r.newItem && <>
      <div className="kv"><span className="small">New: {r.newItem.name}{r.newItem.huid ? ` (HUID ${r.newItem.huid})` : ""}, {r.newItem.netMg} g {r.newItem.karat} at ₹{r.newItem.rate}/g selling rate</span><b>{inr(r.newItem.gold)}</b></div>
      <div className="kv"><span className="small">Making {r.newItem.makingPct}%</span><b>{inr(r.newItem.making)}</b></div>
      <div className="kv"><span className="small">GST 3% on the new jewellery</span><b>{inr(r.newItem.gst)}</b></div>
      <div className="kv"><span><b>New jewellery total</b></span><b>{inr(r.newItem.total)}</b></div>
    </>}
    {loan && <>
      <div className="kv"><span className="small">Gold value of all pledged pieces</span><b>{inr(r.loan.goldValue)}</b></div>
      <div className="kv"><span className="small">Most the shop lends: {r.loan.ltvPct}% of gold value</span><b>{inr(r.loan.max)}</b></div>
      <div className="kv"><span className="small">Interest {r.loan.interestPctMonth}% a month (per day after the first month)</span><b>{inr(r.loan.perMonth)} a month</b></div>
      <div className="kv"><span className="small">Due at the end of {r.loan.months} months ({new Date(r.loan.dueDate).toLocaleDateString("en-IN")}) if nothing is paid before</span><b>{inr(r.loan.dueAtTerm)}</b></div>
    </>}
    <div className="kv" style={{ fontSize: 17 }}><span><b>{r.balance.who[0].toUpperCase() + r.balance.who.slice(1)}</b></span><b>{inr(r.balance.amount)}</b></div>
  </div>;
}
