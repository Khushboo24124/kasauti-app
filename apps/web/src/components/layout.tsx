// Shared chrome in the original Kasauti look: maroon header, bottom nav, form field.
import type { ReactNode } from "react";
import { go } from "../lib/router";

export function Header({ sub, right, home = "/" }: { sub?: string; right?: ReactNode; home?: string }) {
  return (
    <div className="top">
      <div className="row">
        <div className="brand" onClick={() => go(home)}>
          <div className="mark">क</div>
          <div><b>Kasauti</b><small>{sub ?? "Honest gold, on record"}</small></div>
        </div>
        {right}
      </div>
    </div>
  );
}

export type NavItem = { id: string; icon: ReactNode; label: string; to: string };
export function Nav({ items, active }: { items: NavItem[]; active: string }) {
  return (
    <nav className="nav wide noprint">
      <div className="in">
        {items.map(i => (
          <button key={i.id} className={active === i.id ? "on" : ""} onClick={() => go(i.to)}>
            <span className="i">{i.icon}</span>{i.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return <label className="f">{label}{hint && <span className="hint">{hint}</span>}{children}{error && <span className="err">{error}</span>}</label>;
}
