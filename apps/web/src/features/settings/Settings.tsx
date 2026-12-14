// Today's rates and the shop's terms. Each term appears as its own line on customer reports.
import { useEffect, useState } from "react";
import { Header, Field } from "../../components/layout";
import { shopApi, setToken } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { when } from "../../lib/format";
import { go } from "../../lib/router";

type View = { shop: any; rates: { sell24: string | null; buy24: string | null; setAt: string | null }; terms: Record<string, string | number> };

export function Settings() {
  const { data, err, setData } = useLoad(() => shopApi<View>("/shop/settings"));
  const [rates, setRates] = useState({ sell24: "", buy24: "" });
  const [terms, setTerms] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ part: string; text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    if (!data) return;
    setRates({ sell24: data.rates.sell24 ?? "", buy24: data.rates.buy24 ?? "" });
    setTerms(Object.fromEntries(Object.entries(data.terms).map(([k, v]) => [k, String(v)])));
  }, [data]);
  const save = async (part: "rates" | "terms", body: unknown) => {
    setMsg(null);
    try { setData(await shopApi<View>(`/shop/settings/${part}`, { method: "PUT", body })); setMsg({ part, text: "Saved" }); }
    catch (e: any) { setMsg({ part, text: e.message, bad: true }); }
  };
  const T = (k: string, label: string, hint?: string) => <Field label={label} hint={hint}><input className="in" inputMode="decimal" value={terms[k] ?? ""} onChange={e => setTerms({ ...terms, [k]: e.target.value })} /></Field>;
  const Msg = ({ part }: { part: string }) => msg?.part === part ? <div className={msg.bad ? "err" : "small"} style={msg.bad ? undefined : { color: "var(--fair)" }}>{msg.text}</div> : null;
  return (
    <>
      <Header sub="Settings" right={<button className="btn sm ghost" style={{ color: "#fff", borderColor: "rgba(255,255,255,.3)" }} onClick={() => setToken(null)}>Log out</button>} />
      <div className="page">
        {err && <div className="err">{err}</div>}
        {data?.shop.isDemo && <div className="demo-banner">Demo shop: sample data, readings marked SIMULATED.</div>}
        {data && <div><h2 className="serif">{data.shop.name}</h2><div className="small muted">{data.shop.ownerName} · {data.shop.city} · {data.shop.phone}</div></div>}
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Today's rates (24K, per gram)</h3>
          <div className="grid2">
            <Field label="Selling rate (₹)"><input className="in" inputMode="decimal" value={rates.sell24} onChange={e => setRates({ ...rates, sell24: e.target.value })} /></Field>
            <Field label="Buying rate for old gold (₹)"><input className="in" inputMode="decimal" value={rates.buy24} onChange={e => setRates({ ...rates, buy24: e.target.value })} /></Field>
          </div>
          {data?.rates.setAt && <div className="tiny muted">Last set {when(data.rates.setAt)}</div>}
          <Msg part="rates" />
          <button className="btn" onClick={() => save("rates", rates)}>Save rates</button>
        </div>
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Old gold deductions</h3>
          <div className="small muted">Each one is printed as a separate line on the customer's report.</div>
          <div className="grid2">
            {T("meltLossMgPerG", "Melting loss (mg per gram)", "typically 10 to 20")}
            {T("refiningPct", "Refining charge (%)")}
            {T("marginPct", "Shop margin on old gold (%)")}
            {T("makingPct", "Default making charge on new jewellery (%)")}
          </div>
          <h3 style={{ margin: "8px 0 0" }}>Gold loan terms</h3>
          <div className="grid2">
            {T("ltvPct", "Loan as % of gold value")}
            {T("interestPctMonth", "Interest % per month")}
          </div>
          <Msg part="terms" />
          <button className="btn" onClick={() => save("terms", terms)}>Save terms</button>
        </div>
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Kasauti QR measuring scale</h3>
          <div className="small muted">Print your own signed scale sheet. Sizes of pieces are measured on it.</div>
          <button className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={() => go("/settings/scales")}>Print or manage scales</button>
        </div>
      </div>
    </>
  );
}
