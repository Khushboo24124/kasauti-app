// Shop login and sign-up, in the original Kasauti look.
import { useState } from "react";
import { Header, Field } from "../../components/layout";
import { api } from "../../lib/api";
import { setToken } from "../../lib/session";
import { go } from "../../lib/router";

export function Login() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [f, setF] = useState({ phone: "", pin: "", name: "", ownerName: "", city: "", gstin: "", bisReg: "" });
  const [err, setErr] = useState<{ m: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const bad = (k: string) => (err?.field === k ? "in bad" : "in");
  const run = async (path: string, body: unknown) => {
    setBusy(true); setErr(null);
    try { const r = await api<{ token: string }>(path, { body }); setToken(r.token); go("/"); }
    catch (e: any) { setErr({ m: e.message, field: e.field }); }
    setBusy(false);
  };
  return (
    <>
      <Header sub="For jewellers" />
      <div className="page" style={{ maxWidth: 560, margin: "0 auto" }}>
        <div>
          <h2 className="serif">Old gold and gold loans, on record</h2>
          <p className="small muted" style={{ margin: "6px 0 0" }}>Weight, size and purity come from photos and test reports, not typing. The customer agrees by OTP, and both of you keep the same signed report.</p>
        </div>
        <button className="btn gold block" disabled={busy} onClick={() => run("/auth/demo", {})}>Try the demo shop (no sign-up)</button>
        <div className="card stack">
          <div className="chips">
            <button className={"chip" + (mode === "login" ? " on" : "")} onClick={() => setMode("login")}>Log in</button>
            <button className={"chip" + (mode === "register" ? " on" : "")} onClick={() => setMode("register")}>Register my shop</button>
          </div>
          {mode === "register" && <>
            <Field label="Shop name"><input className={bad("name")} value={f.name} onChange={set("name")} /></Field>
            <div className="grid2">
              <Field label="Owner name"><input className={bad("ownerName")} value={f.ownerName} onChange={set("ownerName")} /></Field>
              <Field label="Town / city"><input className={bad("city")} value={f.city} onChange={set("city")} /></Field>
            </div>
            <div className="grid2">
              <Field label="GSTIN" hint="optional"><input className={bad("gstin")} value={f.gstin} onChange={set("gstin")} /></Field>
              <Field label="BIS registration no." hint="optional"><input className="in" value={f.bisReg} onChange={set("bisReg")} /></Field>
            </div>
          </>}
          <div className="grid2">
            <Field label="Mobile"><input className={bad("phone")} inputMode="tel" value={f.phone} onChange={set("phone")} /></Field>
            <Field label="PIN" hint="4 to 6 digits"><input className={bad("pin")} type="password" inputMode="numeric" value={f.pin} onChange={set("pin")} /></Field>
          </div>
          {err && <div className="err">{err.m}</div>}
          <button className="btn block" disabled={busy} onClick={() => run(mode === "login" ? "/auth/login" : "/auth/register", f)}>{mode === "login" ? "Log in" : "Create shop"}</button>
        </div>
        <button className="btn ghost block" onClick={() => go("/me")}>I am a customer: see my gold records</button>
      </div>
    </>
  );
}
