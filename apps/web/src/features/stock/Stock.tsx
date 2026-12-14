// Stock records: every gram by where it is (ready, old gold to melt, melted, pledged, out, sold, returned),
// the shop's exposure to the gold price, GST collected, melt checks and the movement log.
import { useState } from "react";
import { Header, Field } from "../../components/layout";
import { Back, Gallery, Msg, Pick, Tabs } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { useShop } from "../../lib/shop";
import { go } from "../../lib/router";
import { grams, inr, when } from "../../lib/format";
import { demoImage } from "../../lib/media";
import { GRADES, KINDS } from "../customers/labels";

type Tab = "summary" | "items" | "melt" | "moves";
export function Stock() {
  const [tab, setTab] = useState<Tab>("summary");
  return <>
    <Header sub="Stock records" />
    <div className="page">
      <Tabs value={tab} onChange={setTab} options={[["summary", "Summary"], ["items", "Pieces"], ["melt", "Melt check"], ["moves", "Movements"]]} />
      {tab === "summary" ? <Summary /> : tab === "items" ? <Items /> : tab === "melt" ? <Melt /> : <Moves />}
    </div>
  </>;
}

function Summary() {
  const { data: s, err } = useLoad(() => shopApi<any>("/shop/stock/summary"));
  if (err) return <div className="err">{err}</div>;
  if (!s) return <div className="muted">Loading...</div>;
  return <>
    <div className="stats">{s.buckets.filter((b: any) => b.bucket !== "sold" && b.bucket !== "returned").map((b: any) =>
      <div key={b.bucket} className="stat"><span>{b.label}</span><b>{grams(b.net)}</b><span>{b.count} piece{b.count === 1 ? "" : "s"} · fine {grams(b.fine)}</span></div>)}</div>
    <div className="card stack">
      <h3 style={{ margin: 0 }}>Exposure to the gold price</h3>
      <div className="small">The shop's own fine gold (ready, old, melted, out; not customers' pledged gold): <b>{grams(s.ownFine)}</b></div>
      {s.exposure.map((e: any) => <div key={e.perG} className="kv"><span className="small">If the rate moves by {inr(e.perG, 0)} per gram</span><b>{inr(e.value, 0)}</b></div>)}
    </div>
    <div className="grid2">
      <div className="card stack"><h3 style={{ margin: 0 }}>Hallmarked stock</h3><div className="small">{s.hallmarked.count} ready piece(s) with HUID, {grams(s.hallmarked.net)}</div><button className="btn sm ghost" onClick={() => go("/huid")}>HUID tracking</button></div>
      <div className="card stack"><h3 style={{ margin: 0 }}>GST collected on new jewellery (exchanges)</h3><div className="small">This month {inr(s.gst.month)} · all time {inr(s.gst.total)}</div><div className="tiny muted">From approved exchanges recorded here only.</div></div>
    </div>
    <div className="card">
      <h3 style={{ margin: "0 0 4px" }}>Melt checks</h3>
      {s.melts.length === 0 && <div className="small muted">None yet.</div>}
      {s.melts.map((m: any) => <div key={m.id} className="kv"><span className="small">{when(m.at)} · {m.pieces} piece(s) · paid for {grams(m.expectedFine)} fine · got {grams(m.recovered)} at {m.recoveredPurity}% = {grams(m.recoveredFine)} fine</span><b style={{ color: m.short ? "var(--unfair)" : "var(--fair)" }}>{Number(m.diff) > 0 ? "+" : ""}{m.diff} g</b></div>)}
    </div>
  </>;
}

const BUCKETS: [string, string][] = [["", "All"], ["ready", "Ready"], ["old_unmelted", "Old to melt"], ["melted", "Melted"], ["pledged", "Pledged"], ["out", "Out"], ["sold", "Sold"], ["returned", "Returned"], ["consumed", "Melted into lot"]];
function Items() {
  const [bucket, setBucket] = useState("");
  const { data, err, reload } = useLoad(() => shopApi<any[]>(`/shop/stock/items?bucket=${bucket}`), [bucket]);
  const [add, setAdd] = useState(false);
  return <>
    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      <select className="in" style={{ maxWidth: 220 }} value={bucket} onChange={e => setBucket(e.target.value)}>{BUCKETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <button className="btn" onClick={() => setAdd(!add)}>{add ? "Close" : "Add stock"}</button>
    </div>
    {add && <AddItem onDone={() => { setAdd(false); reload(); }} />}
    {err && <div className="err">{err}</div>}
    <ItemTable items={data} />
  </>;
}

export function ItemTable({ items }: { items: any[] | null }) {
  if (!items) return null;
  if (!items.length) return <div className="card small muted">Nothing here.</div>;
  return <div className="card tablewrap"><table className="tbl"><thead><tr><th>Piece</th><th>HUID</th><th>Purity</th><th>Net</th><th>Fine</th><th>Where</th><th>Evidence</th></tr></thead><tbody>
    {items.map(i => <tr key={i.id} style={{ cursor: "pointer" }} onClick={() => go(`/stock/${i.id}`)}>
      <td>{i.description}</td><td>{i.huid ?? "-"}</td><td>{i.grade ?? (i.purity ? `${i.purity}%` : "-")}</td><td>{i.netMg ?? "-"}</td><td>{i.fineMg ?? "-"}</td><td>{i.bucketLabel}</td><td>{i.evidence}</td>
    </tr>)}</tbody></table></div>;
}

function AddItem({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ description: "", kind: "ring", purityBp: "9160", netG: "", grossG: "", huid: "", source: "opening" });
  const [e, setE] = useState<string | null>(null);
  return <div className="card stack">
    <h3 style={{ margin: 0 }}>Add the shop's own stock</h3>
    <div className="small muted">Opening stock or a purchase from a supplier. Purity is as declared (or hallmark if it has a HUID); add the BIS screenshot on the piece afterwards.</div>
    <div className="grid3">
      <Field label="Description"><input className="in" value={f.description} onChange={x => setF({ ...f, description: x.target.value })} /></Field>
      <Field label="Type"><select className="in" value={f.kind} onChange={x => setF({ ...f, kind: x.target.value })}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></Field>
      <Field label="Purity"><select className="in" value={f.purityBp} onChange={x => setF({ ...f, purityBp: x.target.value })}>{GRADES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      <Field label="Net weight (g)"><input className="in" inputMode="decimal" value={f.netG} onChange={x => setF({ ...f, netG: x.target.value })} /></Field>
      <Field label="Gross weight (g)" hint="with stones"><input className="in" inputMode="decimal" value={f.grossG} onChange={x => setF({ ...f, grossG: x.target.value })} /></Field>
      <Field label="HUID (if any)"><input className="in" value={f.huid} onChange={x => setF({ ...f, huid: x.target.value.toUpperCase() })} /></Field>
      <Field label="Source"><select className="in" value={f.source} onChange={x => setF({ ...f, source: x.target.value })}><option value="opening">Opening stock</option><option value="purchase">Bought from supplier</option></select></Field>
    </div>
    <Msg text={e} bad />
    <button className="btn" onClick={async () => { setE(null); try { await shopApi("/shop/stock/items", { body: f }); onDone(); } catch (x: any) { setE(x.message); } }}>Save</button>
  </div>;
}

function Melt() {
  const shop = useShop();
  const { data, reload } = useLoad(() => shopApi<any[]>("/shop/stock/items?bucket=old_unmelted"));
  const [sel, setSel] = useState<string[]>([]);
  const [w, setW] = useState<string | null>(null);
  const [rep, setRep] = useState<string | null>(null);
  const [res, setRes] = useState<any>(null);
  const [e, setE] = useState<string | null>(null);
  const run = async (simulate = false) => {
    setE(null);
    try { setRes(await shopApi("/shop/stock/melts", { body: { itemIds: sel, weightDataUrl: simulate ? demoImage("Melted lot weight") : w, reportDataUrl: simulate ? demoImage("Melted lot test report") : rep, simulate } })); setSel([]); setW(null); setRep(null); reload(); }
    catch (x: any) { setE(x.message); }
  };
  return <div className="card stack">
    <h3 style={{ margin: 0 }}>Melt check: gold paid for vs gold recovered</h3>
    <div className="small muted">Choose the old pieces that went into one melt. Photograph the scale with the melted lot and scan its test report. A shortfall shows at once.</div>
    {data?.length === 0 && <div className="small muted">No old gold waiting to be melted.</div>}
    {data?.map(i => <label key={i.id} className="small" style={{ display: "flex", gap: 8 }}><input type="checkbox" checked={sel.includes(i.id)} onChange={x => setSel(x.target.checked ? [...sel, i.id] : sel.filter(s => s !== i.id))} />{i.description}{i.huid ? ` (HUID ${i.huid})` : ""} · {i.netMg} g at {i.purity}% · fine {i.fineMg} g · {i.evidence}</label>)}
    <div className="row wrap" style={{ gap: 8 }}>
      <Pick label={w ? "Weight photo added" : "Photo of melted lot on scale"} onData={setW} />
      <Pick label={rep ? "Report added" : "Scan test report"} ghost onData={setRep} />
      <button className="btn" disabled={!sel.length || !w || !rep} onClick={() => run()}>Check</button>
      {shop?.isDemo && <button className="btn sm ghost" disabled={!sel.length} onClick={() => run(true)}>Demo: SIMULATED melt readings</button>}
    </div>
    <Msg text={e} bad />
    {res && <div className="card flat">
      {res.evidence.weightSource === "SIMULATED" && <div className="sim-banner">SIMULATED readings</div>}
      <div className="kv"><span>Fine gold paid for</span><b>{grams(res.expectedFine)}</b></div>
      <div className="kv"><span>Melted lot: {grams(res.recovered)} at {res.recoveredPurity}%</span><b>{grams(res.recoveredFine)}</b></div>
      <div className="kv"><span><b>{res.short ? "Short" : "Gain"}</b></span><b style={{ color: res.short ? "var(--unfair)" : "var(--fair)" }}>{res.diff} g</b></div>
    </div>}
  </div>;
}

function Moves() {
  const { data } = useLoad(() => shopApi<any[]>("/shop/stock/moves"));
  return <div className="card tablewrap"><table className="tbl"><thead><tr><th>When</th><th>Piece</th><th>From</th><th>To</th><th>Net g</th><th>Fine g</th><th>Why</th></tr></thead><tbody>
    {data?.map((m, i) => <tr key={i}><td>{when(m.at)}</td><td>{m.item}</td><td>{m.from}</td><td>{m.to}</td><td>{m.net}</td><td>{m.fine ?? "-"}</td><td>{m.reason}</td></tr>)}
  </tbody></table></div>;
}

export const randomHuid = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

export function ItemPage({ id }: { id: string }) {
  const shop = useShop();
  const { data: i, err, setData } = useLoad(() => shopApi<any>(`/shop/stock/items/${id}`), [id]);
  const [e, setE] = useState<string | null>(null);
  const bis = async (dataUrl: string, simulate = false) => {
    setE(null);
    try { await shopApi(`/shop/stock/items/${id}/bis`, { body: { dataUrl, simulate, simulatedHuid: simulate ? randomHuid() : undefined } }); setData(await shopApi(`/shop/stock/items/${id}`)); } catch (x: any) { setE(x.message); }
  };
  return <>
    <Header sub="Piece" right={<Back onClick={() => history.back()} />} />
    <div className="page">
      {err && <div className="err">{err}</div>}
      {i && <>
        <div><h2 className="serif" style={{ marginBottom: 2 }}>{i.description}</h2><div className="small muted">{i.bucketLabel} · {i.netMg} g net{i.grossMg && i.grossMg !== i.netMg ? ` (${i.grossMg} g gross)` : ""} · {i.grade ?? `${i.purity}%`} by {i.evidence} · fine {i.fineMg} g</div></div>
        {i.dealId && <button className="btn sm ghost" style={{ alignSelf: "flex-start" }} onClick={() => go(`/deals/${i.dealId}`)}>Open the deal it came from</button>}
        <div className="card stack">
          <h3 style={{ margin: 0 }}>HUID</h3>
          {i.huid ? <div className="small"><b>{i.huid}</b>{i.bis && <> · {i.bis.purity} · {i.bis.grossWeightG} g · {i.bis.hallmarkDate} {i.bis.checks?.map((c: any) => <span key={c.text} style={{ color: c.ok ? "var(--fair)" : "var(--unfair)" }}> · {c.text}</span>)} <span className="tiny muted">({i.bis.source})</span></>}</div> : <div className="small muted">Not hallmarked.</div>}
          <div className="row wrap" style={{ gap: 8 }}><Pick label="BIS CARE screenshot" onData={u => bis(u)} />{shop?.isDemo && <button className="btn sm ghost" onClick={() => bis(demoImage("BIS CARE"), true)}>Demo: SIMULATED BIS reading</button>}</div>
          <Msg text={e} bad />
        </div>
        <div className="card"><h3 style={{ margin: "0 0 4px" }}>History</h3>{i.moves.map((m: any, k: number) => <div key={k} className="kv"><span className="small">{when(m.at)} · {m.from} to {m.to}</span><span className="small">{m.reason}</span></div>)}</div>
        <Gallery files={i.files} />
      </>}
    </div>
  </>;
}
