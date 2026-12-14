// Route table. A shop must be signed in; each section's screens are added by its own subtask.
import { Nav, Header } from "../components/layout";
import { usePath } from "../lib/router";
import { useToken } from "../lib/session";
import { SECTIONS } from "./sections";
import { Home } from "../features/home/Home";
import { Login } from "../features/auth/Login";
import { Settings } from "../features/settings/Settings";

function Soon({ title }: { title: string }) {
  return <><Header sub={title} /><div className="page"><div className="card muted">{title}: being built.</div></div></>;
}

export function App() {
  const path = usePath();
  const token = useToken();
  if (!token) return <div className="app wide"><Login /></div>;
  const section = SECTIONS.find(s => s.to !== "/" && path.startsWith(s.to)) ?? SECTIONS[0];
  const screen = section.id === "home" ? <Home /> : section.id === "settings" ? <Settings /> : <Soon title={section.label} />;
  return <div className="app wide">{screen}<Nav items={SECTIONS} active={section.id} /></div>;
}
