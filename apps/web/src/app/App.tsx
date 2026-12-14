// Route table. Each section's screens are added by its own subtask.
import { Nav } from "../components/layout";
import { usePath } from "../lib/router";
import { SECTIONS } from "./sections";
import { Home } from "../features/home/Home";
import { Header } from "../components/layout";

function Soon({ title }: { title: string }) {
  return <><Header sub={title} /><div className="page"><div className="card muted">{title}: being built.</div></div></>;
}

export function App() {
  const path = usePath();
  const section = SECTIONS.find(s => s.to !== "/" && path.startsWith(s.to)) ?? SECTIONS[0];
  const screen = section.id === "home" ? <Home /> : <Soon title={section.label} />;
  return <div className="app wide">{screen}<Nav items={SECTIONS} active={section.id} /></div>;
}
