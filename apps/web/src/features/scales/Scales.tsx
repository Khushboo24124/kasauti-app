// Kasauti A4 measuring mat: printed by the shop, 4 signed corner QRs, an L-shaped ruler, a 10 cm test line.
// After printing, the jeweller checks the 10 cm line with a ruler; only a confirmed mat is accepted for measuring.
import { useState } from "react";
import { Header } from "../../components/layout";
import { Back, Msg } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { go } from "../../lib/router";
import { matSvg } from "../../lib/mat";

export function Scales() {
  const { data, reload } = useLoad(() => shopApi<any[]>("/shop/scales"));
  const [sheet, setSheet] = useState<any>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const open = async (id?: string) => { setMsg(null); setSheet(id ? await shopApi(`/shop/scales/${id}`) : await shopApi("/shop/scales", { body: {} })); reload(); };
  const confirmPrint = async (yes: boolean) => {
    if (!yes) { setMsg({ text: "Print again with scale set to 100% / Actual size (not 'Fit to page'), then measure again.", bad: true }); return; }
    await shopApi(`/shop/scales/${sheet.id}/confirm-print`, { body: { tenCm: true } });
    setMsg({ text: "Mat ready. Use this printed sheet for measuring." }); reload();
  };
  const mats = (data ?? []).filter(s => s.layout === "a4mat");
  return <>
    <Header sub="Kasauti measuring mat" right={<Back onClick={() => go("/settings")} label="Settings" />} />
    <div className="page">
      <div className="small muted noprint">One A4 sheet: a signed QR in each corner (the app uses all 4 to straighten the photo and measure in millimetres), a ruler along the bottom and the left side, and a 10 cm test line. Valid 30 days; withdraw it if it is lost.</div>
      <button className="btn gold noprint" style={{ alignSelf: "flex-start" }} onClick={() => open()}>Create a new mat</button>
      {sheet && <div className="card stack">
        <div className="row wrap noprint" style={{ gap: 8 }}>
          <button className="btn" onClick={() => print()}>Print (A4, 100% / Actual size)</button>
          <button className="btn ghost sm" onClick={() => setSheet(null)}>Close</button>
        </div>
        <div className="stack noprint" style={{ background: "#FFF8E6", padding: 10, borderRadius: 10 }}>
          <div className="small"><b>After printing:</b> put a ruler on the bold 10 cm test line at the bottom of the sheet. Is it exactly 10 cm?</div>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn sm green" onClick={() => confirmPrint(true)}>Yes, exactly 10 cm</button>
            <button className="btn sm ghost" onClick={() => confirmPrint(false)}>No, it is different</button>
          </div>
          {msg && <Msg text={msg.text} bad={msg.bad} />}
        </div>
        <div className="mat-sheet" dangerouslySetInnerHTML={{ __html: matSvg(sheet) }} />
      </div>}
      <div className="card noprint">
        <h3 style={{ margin: "0 0 4px" }}>Your mats</h3>
        {mats.length === 0 && <div className="small muted">None yet.</div>}
        {mats.map(s => { const expired = new Date(s.expires_at) < new Date(); return <div key={s.id} className="list-item" style={{ cursor: "default" }}>
          <div><b>{s.id}</b><div className="tiny muted">made {new Date(s.created_at).toLocaleDateString("en-IN")} · valid until {new Date(s.expires_at).toLocaleDateString("en-IN")} · {s.print_confirmed_at ? "print size checked" : "print size not checked yet"}</div></div>
          {s.revoked ? <span className="badge red">Withdrawn</span> : expired ? <span className="badge">Expired</span> : <div className="row" style={{ gap: 6 }}>
            <button className="btn sm ghost" onClick={() => open(s.id)}>{s.print_confirmed_at ? "Print again" : "Print / check size"}</button>
            <button className="btn sm ghost" onClick={async () => { if (confirm("Withdraw this mat? Photos with it will be rejected.")) { await shopApi(`/shop/scales/${s.id}/withdraw`, { body: {} }); reload(); } }}>Withdraw</button>
          </div>}
        </div>; })}
        {(data ?? []).some(s => s.layout !== "a4mat") && <div className="tiny muted" style={{ marginTop: 6 }}>Old single-QR scales are no longer accepted; print the new mat.</div>}
      </div>
    </div>
  </>;
}
