// Today: the rate in use, and everything that needs the jeweller's attention.
import { Header } from "../../components/layout";
import { IconArrow } from "../../components/icons";
import { SECTIONS } from "../../app/sections";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { go } from "../../lib/router";
import { inr, when } from "../../lib/format";
import { MODE_LABEL, STATUS_LABEL } from "../customers/labels";

export function Home() {
  const { data } = useLoad(() => Promise.all([
    shopApi<any>("/shop/settings"), shopApi<any[]>("/shop/deals"), shopApi<any[]>("/shop/loans"), shopApi<any[]>("/shop/gold-out"),
  ]));
  const [settings, deals, loans, out] = data ?? [null, [], [], []];
  const attention: { text: string; to: string; red?: boolean }[] = [];
  deals.filter(d => d.paused).forEach(d => attention.push({ text: `${d.customer}: ${MODE_LABEL[d.mode]} paused by the family co-pilot`, to: `/deals/${d.id}`, red: true }));
  deals.filter(d => !d.paused && ["draft", "otp1", "testing", "otp2"].includes(d.status)).forEach(d => attention.push({ text: `${d.customer}: ${MODE_LABEL[d.mode]}, ${STATUS_LABEL[d.status].toLowerCase()}`, to: `/deals/${d.id}` }));
  deals.filter(d => d.status === "approved").forEach(d => attention.push({ text: `${d.customer}: ${MODE_LABEL[d.mode]} approved, close it after melting`, to: `/deals/${d.id}` }));
  loans.filter(l => l.status === "active" && l.overdue).forEach(l => attention.push({ text: `${l.customer}: gold loan overdue since ${new Date(l.dueAt).toLocaleDateString("en-IN")}, owes ${inr(l.owed.total, 0)}`, to: `/loans/${l.id}`, red: true }));
  out.filter(g => g.status === "out" && g.overdue).forEach(g => attention.push({ text: `${g.party} (${g.destinationLabel.toLowerCase()}): ${g.out} g overdue`, to: "/gold-out", red: true }));
  out.filter(g => g.status === "short").forEach(g => attention.push({ text: `${g.party} returned ${g.loss} g less than sent (allowed ${g.allowedLoss} g)`, to: "/gold-out", red: true }));
  return <>
    <Header sub={settings?.shop.name ?? "Jeweller"} />
    <div className="page">
      {settings?.shop.isDemo && <div className="demo-banner">Demo shop: sample data. Readings from demo buttons are marked SIMULATED everywhere.</div>}
      {settings && <div className="stats">
        {settings.rates.karats.filter((k: any) => ["9990", "9160", "7500"].includes(k.bp)).map((k: any) =>
          <div key={k.bp} className="stat"><span>{k.karat} buy / sell</span><b style={{ fontSize: 16 }}>{k.buy ? `${inr(k.buy, 0)} / ${inr(k.sell, 0)}` : "Not set"}</b></div>)}
        <div className="stat"><span>Rates set</span><b style={{ fontSize: 15 }}>{settings.rates.setAt ? when(settings.rates.setAt) : <a href="/settings" onClick={e => { e.preventDefault(); go("/settings"); }}>Set today's rates</a>}</b></div>
      </div>}
      <div className="card">
        <h3 style={{ margin: "0 0 4px" }}>Needs attention</h3>
        {data && attention.length === 0 && <div className="small muted">Nothing waiting.</div>}
        {attention.map((a, i) => <div key={i} className="list-item" onClick={() => go(a.to)}><span className="small" style={{ color: a.red ? "var(--unfair)" : undefined }}>{a.text}</span><IconArrow size={16} /></div>)}
      </div>
      {SECTIONS.filter(s => s.id !== "home").map(s => (
        <button key={s.id} className="tile" onClick={() => go(s.to)}>
          <span className="ico">{s.icon}</span>
          <span><b>{s.label}</b><span>{s.blurb}</span></span>
          <span className="arrow"><IconArrow size={20} /></span>
        </button>
      ))}
    </div>
  </>;
}
