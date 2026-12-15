// Send an OTP (WhatsApp or SMS) and enter it. Until sending is connected, the OTP is shown on screen, labelled
// as a demo OTP, with a button that opens WhatsApp / SMS with the message ready to send by hand.
import { useState } from "react";
import { shopApi } from "../../lib/session";
import { Msg } from "../../components/ui";

const WHAT: Record<string, string> = { otp1: "OTP to agree to testing", result: "OTP to accept the result", melt: "OTP to agree to melting", otp2: "final OTP", release: "release OTP", unlock: "OTP to allow the change" };
export function OtpBox({ deal, purpose, ready, setData, articleIds, step }: { deal: any; purpose: "otp1" | "result" | "melt" | "otp2" | "release" | "unlock"; ready: boolean; setData: (d: any) => void; articleIds?: string[]; step?: string }) {
  const [sent, setSent] = useState<any>(null);
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const waiting = deal.otpPurpose === purpose && (purpose !== "melt" || (deal.data.pendingMelt ?? []).join() === (articleIds ?? []).join()) && (purpose !== "unlock" || deal.data.pendingUnlock === step);
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await shopApi<any>(`/shop/deals/${deal.id}/otp`, { body: { purpose, articleIds, step } }); setSent(r);
      setData(await shopApi(`/shop/deals/${deal.id}`));
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setMsg(null);
    try { setData(await shopApi(`/shop/deals/${deal.id}/verify`, { body: { otp } })); setSent(null); setOtp(""); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const channel = deal.otpChannel === "sms" ? "SMS" : "WhatsApp";
  return <div className="stack">
    <button className="btn gold" style={{ alignSelf: "flex-start" }} disabled={!ready || busy} onClick={send}>{waiting ? `Send the ${WHAT[purpose]} again` : `Send ${WHAT[purpose]} by ${channel}`}</button>
    {!ready && purpose !== "unlock" && <div className="tiny muted">Finish the list above first.</div>}
    {sent && <div className="card flat stack">
      {sent.sent ? <div className="small">Sent to the customer by {sent.how}.</div> : <>
        <div className="small"><b>{sent.how}.</b> Demo OTP: <b style={{ fontSize: 18, letterSpacing: 2 }}>{sent.demoOtp}</b></div>
        <div className="tiny muted">Shown only because {channel} sending is not connected yet. Send it with the button below; the customer reads it back to you.</div>
        {sent.manualLink && <a className="btn sm ghost" href={sent.manualLink} target="_blank" rel="noreferrer">Open {channel} with the OTP message</a>}
      </>}
      {sent.copilotLink && <><div className="small">Family co-pilot: send the step message ({purpose === "otp1" ? "1 of 2" : "2 of 2"}) with their link to see everything, pause, or approve.</div>
        <a className="btn sm ghost" href={sent.copilotLink} target="_blank" rel="noreferrer">Send step message to {deal.copilot?.name} on WhatsApp</a></>}
    </div>}
    {waiting && <div className="row" style={{ gap: 8 }}>
      <input className="in" inputMode="numeric" maxLength={6} placeholder="OTP from the customer" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} />
      <button className="btn" disabled={otp.length !== 6 || busy} onClick={verify}>Verify</button>
    </div>}
    {waiting && deal.copilot && purpose !== "release" && <div className="tiny muted">Or the family co-pilot approves from their link; this screen updates by itself.</div>}
    <Msg text={msg} bad />
  </div>;
}
