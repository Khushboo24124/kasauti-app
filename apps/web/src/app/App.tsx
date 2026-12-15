// Route table. The handshake report (/d/:id?k=) is public; everything else needs a signed-in shop.
import { Nav } from "../components/layout";
import { usePath } from "../lib/router";
import { useToken } from "../lib/session";
import { SECTIONS } from "./sections";
import { Home } from "../features/home/Home";
import { Login } from "../features/auth/Login";
import { Settings } from "../features/settings/Settings";
import { Customers } from "../features/customers/Customers";
import { Profile } from "../features/customers/Profile";
import { DealDesk } from "../features/deals/DealDesk";
import { LoanPage } from "../features/loans/LoanPage";
import { Report } from "../features/report/Report";
import { Scales } from "../features/scales/Scales";
import { Stock, ItemPage } from "../features/stock/Stock";
import { Huid } from "../features/huid/Huid";
import { GoldOut } from "../features/goldout/GoldOut";
import { MeApp } from "../features/me/MeApp";

function screen(path: string) {
  const p = path.split("/").filter(Boolean);
  switch (p[0]) {
    case undefined: return { id: "home", el: <Home /> };
    case "customers":
      if (!p[1] || p[1] === "exchange" || p[1] === "loans") return { id: "customers", el: <Customers tab={(p[1] as any) ?? "all"} /> };
      return { id: "customers", el: <Profile id={p[1]} /> };
    case "deals": return { id: "customers", el: <DealDesk id={p[1]} /> };
    case "loans": return { id: "customers", el: <LoanPage id={p[1]} /> };
    case "stock": return { id: "stock", el: p[1] ? <ItemPage id={p[1]} /> : <Stock /> };
    case "huid": return { id: "huid", el: <Huid /> };
    case "gold-out": return { id: "out", el: <GoldOut /> };
    case "settings": return { id: "settings", el: p[1] === "scales" ? <Scales /> : <Settings /> };
    default: return { id: "home", el: <Home /> };
  }
}

export function App() {
  const path = usePath();
  const token = useToken();
  const report = /^\/d\/([A-Za-z0-9]+)\/?$/.exec(path);
  if (report) return <Report id={report[1]} />;
  if (path === "/me" || path.startsWith("/me/")) return <MeApp />;
  if (!token) return <div className="app wide"><Login /></div>;
  const s = screen(path);
  return <div className="app wide">{s.el}<Nav items={SECTIONS} active={SECTIONS.some(x => x.id === s.id) ? s.id : "home"} /></div>;
}
