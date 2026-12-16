// Today's rates and the shop's terms. Each term appears as its own line on customer reports.
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Header, Field } from "../../components/layout";
import { shopApi, setToken } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { when } from "../../lib/format";
import { go } from "../../lib/router";

type KRow = { bp: string; karat: string; buy: string | null; sell: string | null };
type Market = { rates: Record<string, string>; label: string; source: string; readAt: string; stale: boolean } | null;
type View = { shop: any; rates: { sell24: string | null; buy24: string | null; setAt: string | null; karats: KRow[]; perKaratSet: boolean }; terms: Record<string, string | number>; market?: Market };

/** How far the shop's selling rate is from today's IBJA rate for the same karat. */
function VsMarket({ sell, ibjaPaise }: { sell: string; ibjaPaise?: string }) {
  if (!ibjaPaise) return <div className="tiny muted">No IBJA rate for this karat</div>;
  const mine = Number(sell), ibja = Number(ibjaPaise) / 100;
  if (!(mine > 0)) return null;
  const pct = (mine - ibja) / ibja * 100, rs = mine - ibja;
  const same = Math.abs(pct) < 0.05;
  return <div className="tiny" style={{ color: same ? "var(--fair)" : pct > 0 ? "#8A5A00" : "var(--fair)" }}>
    {same ? "Same as IBJA" : `${Math.abs(pct).toFixed(2)}% ${pct > 0 ? "above" : "below"} IBJA (₹${Math.abs(rs).toLocaleString("en-IN", { maximumFractionDigits: 2 })}/g)`}
  </div>;
}

export function Settings() {
  const { data, err, setData } = useLoad(() => shopApi<View>("/shop/settings"));
  const [rates, setRates] = useState<Record<string, { buy: string; sell: string }>>({});
  const [terms, setTerms] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ part: string; text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    if (!data) return;
    setRates(Object.fromEntries(data.rates.karats.map(k => [k.bp, { buy: k.buy ?? "", sell: k.sell ?? "" }])));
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
          <h3 style={{ margin: 0 }}>Today's rates for every karat (per gram)</h3>
          <div className="small muted">Old gold is bought at its karat's buying rate; a tested purity between karats uses the nearest karat's rate, scaled to the purity. New jewellery is sold at its karat's selling rate.</div>
          <table className="tbl"><thead><tr><th>Karat</th><th>Buying rate, old gold (₹)</th><th>Selling rate (₹)</th><th>IBJA today (₹)</th></tr></thead><tbody>
            {data?.rates.karats.map(k => <tr key={k.bp}><td><b>{k.karat}</b> <span className="tiny muted">{(Number(k.bp) / 100).toFixed(1)}%</span></td>
              <td><input className="in" aria-label={`${k.karat} buying rate`} inputMode="decimal" value={rates[k.bp]?.buy ?? ""} onChange={e => setRates({ ...rates, [k.bp]: { ...rates[k.bp], buy: e.target.value } })} /></td>
              <td><input className="in" aria-label={`${k.karat} selling rate`} inputMode="decimal" value={rates[k.bp]?.sell ?? ""} onChange={e => setRates({ ...rates, [k.bp]: { ...rates[k.bp], sell: e.target.value } })} />
                {data?.market && <VsMarket sell={rates[k.bp]?.sell ?? ""} ibjaPaise={data.market.rates[k.bp]} />}</td>
              <td className="small">{data?.market?.rates[k.bp] ? (Number(data.market.rates[k.bp]) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "–"}</td></tr>)}
          </tbody></table>
          {data && !data.rates.perKaratSet && data.rates.sell24 && <div className="tiny" style={{ color: "#8A5A00" }}>Only 24K was set before: the other karats are filled in proportionally as a starting point. Check them and save.</div>}
          {data?.rates.setAt && <div className="tiny muted">Last set {when(data.rates.setAt)}</div>}
          {data && (data.market
            ? <div className="tiny muted">IBJA rate: {data.market.label}, per gram, before GST and making. Source: {data.market.source}, read {when(data.market.readAt)}.{data.market.stale ? " Could not read a newer rate just now; this is the last one read." : ""} For comparison only; it does not change your rates.</div>
            : <div className="tiny" style={{ color: "#8A5A00" }}>Today's IBJA rate could not be read right now, so there is no comparison. Your rates are not affected.</div>)}
          <Msg part="rates" />
          <button className="btn" onClick={() => save("rates", { karats: rates })}>Save rates</button>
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
          <h3 style={{ margin: 0 }}>Kasauti measuring mat (A4)</h3>
          <div className="small muted">Print your own signed mat and check its 10 cm line with a ruler. Sizes of pieces are measured on it.</div>
          <button className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={() => go("/settings/scales")}>Print or manage mats</button>
        </div>
        {(data as any)?.qrCode && <ShopQr code={(data as any).qrCode} name={data!.shop.name} />}
      </div>
    </>
  );
}

/** The shop's own QR for the counter. Customers scan it in the Kasauti customer app to follow their records live. */
function ShopQr({ code, name }: { code: string; name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const url = `${location.origin}/me/shop/${code}`;
  useEffect(() => { if (ref.current) QRCode.toCanvas(ref.current, url, { margin: 1, width: 220 }); }, [url]);
  return <div className="card stack shop-qr">
    <h3 style={{ margin: 0 }}>Your shop QR (for the counter)</h3>
    <div className="small muted noprint">Print it and keep it at the counter. The customer scans it with the Kasauti customer app (or the phone camera) and sees, live, what you record for their mobile number. They can only read it; they cannot change anything.</div>
    <div className="row wrap" style={{ gap: 16, alignItems: "center" }}>
      <canvas ref={ref} style={{ width: 220, height: 220 }} />
      <div className="stack" style={{ gap: 4 }}>
        <b>{name}</b>
        <div className="small">Scan to see your gold record</div>
        <div className="tiny muted">Shop code {code}</div>
      </div>
    </div>
    <button className="btn ghost noprint" style={{ alignSelf: "flex-start" }} onClick={() => { document.body.classList.add("print-qr"); print(); document.body.classList.remove("print-qr"); }}>Print</button>
  </div>;
}
