// HUID / non-HUID tracking: hallmarked and non-hallmarked pieces, where each one is, and adding a HUID from BIS CARE.
import { useState } from "react";
import { Header } from "../../components/layout";
import { Tabs } from "../../components/ui";
import { shopApi } from "../../lib/session";
import { useLoad } from "../../lib/useLoad";
import { grams } from "../../lib/format";
import { ItemTable } from "../stock/Stock";

export function Huid() {
  const [tab, setTab] = useState<"yes" | "no">("yes");
  const { data } = useLoad(() => shopApi<any[]>(`/shop/stock/items?huid=${tab}`), [tab]);
  const inShop = data?.filter(i => !["sold", "returned", "consumed"].includes(i.bucket)) ?? [];
  const net = inShop.reduce((a, i) => a + Number(i.netMg ?? 0), 0);
  return <>
    <Header sub="HUID tracking" />
    <div className="page">
      <Tabs value={tab} onChange={setTab} options={[["yes", "Hallmarked (HUID)"], ["no", "Not hallmarked"]]} />
      <div className="stats">
        <div className="stat"><span>In the shop now</span><b>{inShop.length}</b></div>
        <div className="stat"><span>Net weight</span><b>{grams(net)}</b></div>
        <div className="stat"><span>Out (karigar, hallmarking, lab)</span><b>{inShop.filter(i => i.bucket === "out").length}</b></div>
      </div>
      <div className="small muted">{tab === "yes" ? "Each HUID can be in your stock only once. A HUID read from a BIS CARE screenshot is compared with the piece's weight." : "Open a piece to add its HUID from a BIS CARE screenshot, or send it for hallmarking from Gold out: HUIDs are added when it comes back."}</div>
      <ItemTable items={data} />
    </div>
  </>;
}
