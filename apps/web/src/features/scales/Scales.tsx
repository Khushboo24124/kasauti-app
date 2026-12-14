// Kasauti QR measuring scale: printed by the shop, one signed QR per sheet, 30 days, can be withdrawn.
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Header } from "../../components/layout";
import { Back } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { go } from "../../lib/router";

export function Scales() {
  const { data, reload } = useLoad(() => shopApi<any[]>("/shop/scales"));
  const [sheet, setSheet] = useState<any>(null);
  const qrRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (sheet && qrRef.current) QRCode.toCanvas(qrRef.current, sheet.qr, { margin: 0, width: 360 }); }, [sheet]);
  return <>
    <Header sub="QR measuring scale" right={<Back onClick={() => go("/settings")} label="Settings" />} />
    <div className="page">
      <p className="small muted noprint">Print at 100% (turn off "fit to page"). Each sheet has its own QR, signed for your shop and valid for 30 days. The QR's printed side (30 mm) is the ruler, so a photo of a piece on this sheet gives its size. A copied, altered, expired or withdrawn QR is rejected.</p>
      <button className="btn gold noprint" onClick={async () => { setSheet(await shopApi("/shop/scales", { body: {} })); reload(); }}>Create a new scale sheet</button>
      {sheet && <div className="card">
        <div className="print-sheet">
          <div style={{ display: "flex", gap: "6mm", alignItems: "flex-start" }}>
            <canvas ref={qrRef} style={{ width: `${sheet.qrMm}mm`, height: `${sheet.qrMm}mm` }} />
            <div className="small"><b>Kasauti measuring scale</b><br />{sheet.shopName}<br />Scale {sheet.id}<br />Valid until {new Date(sheet.expiresAt).toLocaleDateString("en-IN")}<br />QR side = {sheet.qrMm} mm</div>
          </div>
          <svg style={{ width: "150mm", height: "14mm", marginTop: "6mm" }} viewBox="0 0 150 14">
            {Array.from({ length: 151 }, (_, i) => <line key={i} x1={i + 0.1} x2={i + 0.1} y1={0} y2={i % 10 ? (i % 5 ? 3 : 4) : 6} stroke="#000" strokeWidth={0.2} />)}
            {Array.from({ length: 16 }, (_, i) => <text key={i} x={i * 10 + 0.1} y={10} fontSize={3} textAnchor="middle">{i}</text>)}
          </svg>
          <div className="tiny">Centimetres. Place the piece in the box, keep the whole QR in the photo, shoot from straight above (and once from the side for height).</div>
          <div style={{ border: "0.3mm dashed #999", width: "120mm", height: "60mm", marginTop: "3mm" }} />
        </div>
        <button className="btn noprint" style={{ marginTop: 10 }} onClick={() => print()}>Print</button>
      </div>}
      <div className="card noprint">
        <h3 style={{ margin: "0 0 4px" }}>Your scales</h3>
        {data?.length === 0 && <div className="small muted">None yet.</div>}
        {data?.map(s => { const expired = new Date(s.expires_at) < new Date(); return <div key={s.id} className="list-item" style={{ cursor: "default" }}>
          <div><b>{s.id}</b><div className="tiny muted">made {new Date(s.created_at).toLocaleDateString("en-IN")} · valid until {new Date(s.expires_at).toLocaleDateString("en-IN")}</div></div>
          {s.revoked ? <span className="badge red">Withdrawn</span> : expired ? <span className="badge">Expired</span> :
            <button className="btn sm ghost" onClick={async () => { if (confirm("Withdraw this scale? Photos with it will be rejected.")) { await shopApi(`/shop/scales/${s.id}/withdraw`, { body: {} }); reload(); } }}>Withdraw</button>}
        </div>; })}
      </div>
    </div>
  </>;
}
