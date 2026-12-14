// Gold out: karigars, hallmarking centres, labs / testing shops, refiners.
// Weight out and back are read from scale photos; a return short by more than the allowed loss is flagged.
import { useState } from "react";
import { Header, Field } from "../../components/layout";
import { Gallery, Msg, Pick } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { useShop } from "../../lib/shop";
import { grams, when } from "../../lib/format";
import { demoImage } from "../../lib/media";
import { randomHuid } from "../stock/Stock";

const DEST: [string, string][] = [["karigar", "Karigar"], ["hallmarking", "Hallmarking centre"], ["lab", "Lab / testing shop"], ["refiner", "Refiner"], ["other", "Other"]];

export function GoldOut() {
  const { data, err, reload } = useLoad(() => shopApi<any[]>("/shop/gold-out"));
  const [open, setOpen] = useState(false);
  const out = data?.filter(g => g.status === "out") ?? [];
  return <>
    <Header sub="Gold out" />
    <div className="page">
      <div className="stats">
        <div className="stat"><span>Out now</span><b>{grams(out.reduce((a, g) => a + Number(g.out), 0))}</b><span>{out.length} record(s)</span></div>
        <div className="stat"><span>Overdue</span><b style={{ color: out.some(g => g.overdue) ? "var(--unfair)" : undefined }}>{out.filter(g => g.overdue).length}</b></div>
        <div className="stat"><span>Came back short</span><b style={{ color: data?.some(g => g.status === "short") ? "var(--unfair)" : undefined }}>{data?.filter(g => g.status === "short").length ?? 0}</b></div>
      </div>
      <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(!open)}>{open ? "Close" : "Send gold out"}</button>
      {open && <Send onDone={() => { setOpen(false); reload(); }} />}
      {err && <div className="err">{err}</div>}
      {data?.length === 0 && <div className="card small muted">Nothing sent out yet.</div>}
      {data?.map(g => <Record key={g.id} g={g} onChange={reload} />)}
    </div>
  </>;
}

function Send({ onDone }: { onDone: () => void }) {
  const shop = useShop();
  const { data: items } = useLoad(() => shopApi<any[]>("/shop/stock/items"));
  const avail = items?.filter(i => ["ready", "old_unmelted", "melted"].includes(i.bucket)) ?? [];
  const [f, setF] = useState({ destination: "karigar", partyName: "", partyPhone: "", purpose: "", expectedBack: "", allowedLossG: "" });
  const [sel, setSel] = useState<string[]>([]);
  const [w, setW] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [e, setE] = useState<string | null>(null);
  const send = async (simulate = false) => {
    setE(null);
    try { await shopApi("/shop/gold-out", { body: { ...f, itemIds: sel, weightDataUrl: simulate ? demoImage("Weight going out") : w, photos: simulate ? [demoImage("Pieces going out")] : photos, simulate } }); onDone(); }
    catch (x: any) { setE(x.message); }
  };
  return <div className="card stack">
    <div className="grid3">
      <Field label="Going to"><select className="in" value={f.destination} onChange={x => setF({ ...f, destination: x.target.value })}>{DEST.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      <Field label="Name"><input className="in" value={f.partyName} onChange={x => setF({ ...f, partyName: x.target.value })} /></Field>
      <Field label="Mobile (optional)"><input className="in" inputMode="tel" value={f.partyPhone} onChange={x => setF({ ...f, partyPhone: x.target.value })} /></Field>
      <Field label="Purpose"><input className="in" placeholder="make 2 bangles, hallmark, test..." value={f.purpose} onChange={x => setF({ ...f, purpose: x.target.value })} /></Field>
      <Field label="Expected back"><input className="in" type="date" value={f.expectedBack} onChange={x => setF({ ...f, expectedBack: x.target.value })} /></Field>
      <Field label="Allowed loss (g)" hint="agreed wastage"><input className="in" inputMode="decimal" value={f.allowedLossG} onChange={x => setF({ ...f, allowedLossG: x.target.value })} /></Field>
    </div>
    <div className="small"><b>Pieces going out</b></div>
    {avail.length === 0 && <div className="small muted">No stock in the shop.</div>}
    {avail.map(i => <label key={i.id} className="small" style={{ display: "flex", gap: 8 }}><input type="checkbox" checked={sel.includes(i.id)} onChange={x => setSel(x.target.checked ? [...sel, i.id] : sel.filter(s => s !== i.id))} />{i.description}{i.huid ? ` (HUID ${i.huid})` : ""} · {i.netMg} g · {i.bucketLabel}</label>)}
    <div className="row wrap" style={{ gap: 8 }}>
      <Pick label={w ? "Weight photo added" : "Photo of scale with the pieces"} onData={setW} />
      <Pick label={`Photo of pieces (${photos.length})`} ghost onData={u => setPhotos([...photos, u].slice(0, 4))} />
      <button className="btn" disabled={!sel.length || !w} onClick={() => send()}>Send out</button>
      {shop?.isDemo && <button className="btn sm ghost" disabled={!sel.length} onClick={() => send(true)}>Demo: SIMULATED weight</button>}
    </div>
    <Msg text={e} bad />
  </div>;
}

function Record({ g, onChange }: { g: any; onChange: () => void }) {
  const shop = useShop();
  const [ret, setRet] = useState(false);
  const [w, setW] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [huids, setHuids] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string[]>([]);
  const [simG, setSimG] = useState("");
  const [e, setE] = useState<string | null>(null);
  const back = async (simulate = false) => {
    setE(null);
    try {
      await shopApi(`/shop/gold-out/${g.id}/return`, { body: { weightDataUrl: simulate ? demoImage("Weight coming back") : w, note, huids, failed, simulate, simulatedGrams: simulate && simG ? Number(simG) : undefined } });
      setRet(false); onChange();
    } catch (x: any) { setE(x.message); }
  };
  const badge = g.status === "short" ? "badge red" : g.status === "back" ? "badge green" : g.overdue ? "badge red" : "badge warn";
  return <div className="card stack">
    <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
      <div><b>{g.destinationLabel}: {g.party}</b>{g.partyPhone ? <span className="tiny muted"> · {g.partyPhone}</span> : null}<div className="tiny muted">{g.purpose} · sent {when(g.sentAt)}{g.expectedBack ? ` · expected back ${new Date(g.expectedBack).toLocaleDateString("en-IN")}` : ""}</div></div>
      <span className={badge}>{g.status === "short" ? "Came back short" : g.status === "back" ? "Back" : g.overdue ? "Overdue" : "Out"}</span>
    </div>
    <div className="small">Out {grams(g.out)}{g.back && <> · back {grams(g.back)} · loss {grams(g.loss)} (allowed {grams(g.allowedLoss)})</>}</div>
    <div className="tiny muted">{g.items.map((i: any) => `${i.description}${i.huid ? ` (HUID ${i.huid})` : ""}`).join(", ")}{g.evidence?.outWeight === "SIMULATED" || g.evidence?.backWeight === "SIMULATED" ? " · SIMULATED weights" : ""}</div>
    {g.backNote && <div className="tiny">Note: {g.backNote}</div>}
    {g.status === "out" && !ret && <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => setRet(true)}>Record return</button>}
    {ret && <div className="card flat stack">
      <div className="small muted">Photograph the scale with everything that came back. The weight is read from the photo and compared with the weight sent.</div>
      {g.destination === "hallmarking" && g.items.map((i: any) => <div key={i.id} className="row" style={{ gap: 8 }}>
        <span className="small" style={{ minWidth: 140 }}>{i.description}</span>
        <input className="in" placeholder="HUID given" value={huids[i.id] ?? ""} onChange={x => setHuids({ ...huids, [i.id]: x.target.value.toUpperCase() })} />
        {shop?.isDemo && <button className="btn sm ghost" onClick={() => setHuids({ ...huids, [i.id]: randomHuid() })}>Demo HUID</button>}
        <label className="tiny"><input type="checkbox" checked={failed.includes(i.id)} onChange={x => setFailed(x.target.checked ? [...failed, i.id] : failed.filter(f => f !== i.id))} /> failed</label>
      </div>)}
      <input className="in" placeholder="Note (what came back)" value={note} onChange={x => setNote(x.target.value)} />
      <div className="row wrap" style={{ gap: 8 }}>
        <Pick label={w ? "Weight photo added" : "Photo of scale"} onData={setW} />
        <button className="btn" disabled={!w} onClick={() => back()}>Save return</button>
        {shop?.isDemo && <><input className="in" style={{ maxWidth: 150 }} placeholder="demo grams" value={simG} onChange={x => setSimG(x.target.value)} /><button className="btn sm ghost" onClick={() => back(true)}>Demo: SIMULATED weight</button></>}
      </div>
      <Msg text={e} bad />
    </div>}
    <Gallery files={g.files} />
  </div>;
}
