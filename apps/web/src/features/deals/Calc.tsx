// The calculation, line by line, as the customer sees it on the report.
import { inr } from "../../lib/format";

const money = (s: string) => Number(s) < 0 ? `− ${inr(Math.abs(Number(s)))}` : inr(s);
export function Calc({ r }: { r: any }) {
  if (!r) return null;
  return <div className="card flat">
    {r.simulated?.length > 0 && <div className="sim-banner" style={{ marginBottom: 8 }}>SIMULATED readings used: {r.simulated.join(", ")}. Demo only, not a real result.</div>}
    <div className="tiny muted">Buying rate {inr(r.rate24)}/g (24K, fixed when the deal started) · net {r.netMg} g · purity {r.purity}% by {r.evidence}</div>
    {r.claim && <div className="small" style={{ margin: "6px 0", color: r.claim.lowerBy ? "var(--unfair)" : "var(--fair)" }}>
      Old bill from {r.claim.shop ?? "the original shop"}{r.claim.date ? ` (${r.claim.date})` : ""} claimed {r.claim.karat} ({r.claim.claimed}%); the test found {r.claim.tested}%.
      {r.claim.lowerBy ? ` ${r.claim.lowerBy} points lower than the bill: the shortfall comes from the original seller, not this shop.` : " Matches or exceeds the bill."}
    </div>}
    {r.evidenceNote && <div className="tiny" style={{ color: "#8A5A00" }}>{r.evidenceNote}</div>}
    {!r.loan && <>
      {r.old.lines.map((l: any) => <div key={l.key} className="kv"><span className="small">{l.label}</span><b>{money(l.amount)}</b></div>)}
      <div className="kv"><span><b>Old gold value after deductions</b> <span className="tiny muted">({r.old.payoutOfGold}% of gold value)</span></span><b>{inr(r.old.payout)}</b></div>
    </>}
    {r.newItem && <>
      <div className="kv"><span className="small">New: {r.newItem.name}{r.newItem.huid ? ` (HUID ${r.newItem.huid})` : ""}, {r.newItem.netMg} g at {r.newItem.purity}%, selling rate {inr(r.newItem.rate24)}/g 24K</span><b>{inr(r.newItem.gold)}</b></div>
      <div className="kv"><span className="small">Making {r.newItem.makingPct}%</span><b>{inr(r.newItem.making)}</b></div>
      <div className="kv"><span className="small">GST 3% on the new jewellery</span><b>{inr(r.newItem.gst)}</b></div>
      <div className="kv"><span><b>New jewellery total</b></span><b>{inr(r.newItem.total)}</b></div>
    </>}
    {r.loan && <>
      <div className="kv"><span className="small">Gold value (before deductions)</span><b>{inr(r.loan.goldValue)}</b></div>
      <div className="kv"><span className="small">Most the shop lends: {r.loan.ltvPct}% of gold value</span><b>{inr(r.loan.max)}</b></div>
      <div className="kv"><span className="small">Interest {r.loan.interestPctMonth}% a month (per day after the first month)</span><b>{inr(r.loan.perMonth)} a month</b></div>
      <div className="kv"><span className="small">Due at the end of {r.loan.months} months ({new Date(r.loan.dueDate).toLocaleDateString("en-IN")}) if nothing is paid before</span><b>{inr(r.loan.dueAtTerm)}</b></div>
    </>}
    <div className="kv" style={{ fontSize: 17 }}><span><b>{r.balance.who[0].toUpperCase() + r.balance.who.slice(1)}</b></span><b>{inr(r.balance.amount)}</b></div>
  </div>;
}
