import { useEffect, useState } from "react";
import { Header } from "../../components/layout";
import { IconArrow } from "../../components/icons";
import { SECTIONS } from "../../app/sections";
import { api } from "../../lib/api";
import { go } from "../../lib/router";

export function Home() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => { api("/health").then(() => setOk(true), () => setOk(false)); }, []);
  return (
    <>
      <Header sub="Jeweller" />
      <div className="page">
        <div><h2 className="serif">Your shop</h2><p className="small muted" style={{ margin: "4px 0 0" }}>Every number from evidence, agreed by the customer.</p></div>
        {SECTIONS.filter(s => s.id !== "home").map(s => (
          <button key={s.id} className="tile" onClick={() => go(s.to)}>
            <span className="ico">{s.icon}</span>
            <span><b>{s.label}</b><span>{s.blurb}</span></span>
            <span className="arrow"><IconArrow size={20} /></span>
          </button>
        ))}
        <div className="tiny muted">Server: {ok === null ? "checking…" : ok ? "connected" : "not reachable"}</div>
      </div>
    </>
  );
}
