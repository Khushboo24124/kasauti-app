// The receipt as a picture, to send on WhatsApp: shop, customer, each piece, the totals, the consents and a QR
// to the full record. SIMULATED readings are printed in a yellow band at the top, never hidden.
import QRCode from "qrcode";

type Line = { text: string; right?: string; size?: number; bold?: boolean; color?: string; band?: string; gap?: number };

const W = 1080, PAD = 56, MAROON = "#5B1A1A", GOLD = "#E6B94C", INK = "#2A1A14", MUTED = "#7A6A5E", RED = "#A3261A", GREEN = "#2F6B3A";
const inr = (v: any) => "Rs " + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v: any) => v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";

/** One deal (the shop's deal view or the public report) as a receipt picture. */
export async function receiptCanvas(d: any, reportUrl: string): Promise<HTMLCanvasElement> {
  const r = d.result, D = d.data, loan = d.mode === "pledge";
  const mode = loan ? "Gold loan" : d.mode === "sell" ? "Old gold sale" : "Old gold exchange";
  const lines: Line[] = [];
  if (r?.simulated?.length) lines.push({ text: `SIMULATED readings: ${r.simulated.join(", ")}. Demo only, not a real result.`, band: "#FCE7A2", bold: true, size: 26 });
  lines.push({ text: `${d.customer.name}`, size: 34, bold: true });
  lines.push({ text: `${mode} · Deal ${d.id} · ${day(d.createdAt)}`, color: MUTED });
  lines.push({ text: "", gap: 6 });
  for (const a of r?.articles ?? []) {
    lines.push({ text: `${a.label}${a.huid ? `  ·  HUID ${a.huid}` : ""}`, bold: true, size: 30, gap: 14 });
    lines.push({ text: `${a.netMg} g net  ·  ${a.purity}% gold, by ${a.evidence}`, color: a.evidence?.includes("SIMULATED") ? RED : INK });
    const t = (d.data?.articles ?? []).find((x: any) => x.id === a.id)?.test;
    if (t?.transcript) lines.push({ text: `Jeweller's voice verdict: "${t.transcript}" (recording in the full record)`, size: 22, color: MUTED });
    if (a.claim) lines.push({ text: `Old bill said ${a.claim.karat} (${a.claim.claimed}%); test found ${a.claim.tested}%`, color: a.claim.lowerBy ? RED : GREEN, size: 24 });
    if (loan) lines.push({ text: `Gold value at Rs ${a.rate}/g`, right: inr(a.gold) });
    else lines.push({ text: `Value of this piece (${a.payoutOfGold}% of gold value)`, right: inr(a.payout) });
  }
  if (r?.newItem) {
    lines.push({ text: `New: ${r.newItem.name}${r.newItem.huid ? ` (HUID ${r.newItem.huid})` : ""}`, bold: true, size: 30, gap: 14 });
    lines.push({ text: `${r.newItem.netMg} g ${r.newItem.karat}, gold`, right: inr(r.newItem.gold) });
    lines.push({ text: `Making ${r.newItem.makingPct}%`, right: inr(r.newItem.making) });
    lines.push({ text: "GST 3%", right: inr(r.newItem.gst) });
    lines.push({ text: "New jewellery total", right: inr(r.newItem.total), bold: true });
  }
  if (loan && r?.loan) {
    lines.push({ text: "Loan", bold: true, size: 30, gap: 14 });
    lines.push({ text: `Interest ${r.loan.interestPctMonth}% a month`, right: `${inr(r.loan.perMonth)} a month` });
    lines.push({ text: `Due by ${new Date(r.loan.dueDate).toLocaleDateString("en-IN")} if nothing is paid before`, right: inr(r.loan.dueAtTerm) });
  }
  if (r?.balance) lines.push({ text: r.balance.who[0].toUpperCase() + r.balance.who.slice(1), right: inr(r.balance.amount), bold: true, size: 36, band: "#F3EAD6", gap: 18 });
  if (D.payment) lines.push({ text: `Paid by: ${({ cash: "cash", bank: "bank transfer", upi: "UPI", adjusted: "adjusted in the bill" } as any)[D.payment] ?? D.payment}`, color: MUTED });
  lines.push({ text: "Customer's OTPs", bold: true, gap: 16 });
  if (D.otp1At) lines.push({ text: `Agreed to testing · ${day(D.otp1At)}`, size: 24, color: MUTED });
  if (D.resultAt) lines.push({ text: `Accepted the purity result · ${day(D.resultAt)}`, size: 24, color: MUTED });
  if (D.otp2At) lines.push({ text: `Final OK · ${day(D.otp2At)}`, size: 24, color: MUTED });
  lines.push({ text: d.signed ? "Signed record: cannot be changed after the final OTP." : "Not final yet.", size: 24, color: d.signed ? GREEN : RED, gap: 10 });

  // measure
  const cv = document.createElement("canvas"), x = cv.getContext("2d")!;
  const font = (l: Line) => `${l.bold ? "700" : "400"} ${l.size ?? 26}px system-ui, "Segoe UI", Roboto, sans-serif`;
  const wrap = (l: Line) => {
    x.font = font(l);
    const max = W - PAD * 2 - (l.right ? 320 : 0) - (l.band ? 32 : 0);
    const out: string[] = []; let cur = "";
    for (const w of l.text.split(" ")) { const t = cur ? `${cur} ${w}` : w; if (x.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t; }
    out.push(cur); return out;
  };
  const HEAD = 190, QR = 230;
  let h = HEAD + 30;
  const laid = lines.map(l => { const rows = wrap(l); const lh = Math.round((l.size ?? 26) * 1.45); const block = rows.length * lh + (l.band ? 20 : 0); const y = h + (l.gap ?? 0); h = y + block; return { l, rows, lh, y, block }; });
  h += 40 + QR + 70;
  cv.width = W; cv.height = h;

  // draw
  x.fillStyle = "#FBF7F0"; x.fillRect(0, 0, W, h);
  x.fillStyle = MAROON; x.fillRect(0, 0, W, HEAD);
  x.fillStyle = GOLD; x.font = "700 30px system-ui, sans-serif"; x.fillText("KASAUTI RECEIPT", PAD, 62);
  x.fillStyle = "#fff"; x.font = "700 42px Georgia, serif"; x.fillText(d.shop?.name ?? "", PAD, 116);
  x.font = "400 24px system-ui, sans-serif"; x.fillStyle = "#F1DDD5";
  x.fillText([d.shop?.city, d.shop?.gstin && `GSTIN ${d.shop.gstin}`, d.shop?.bisReg && `BIS ${d.shop.bisReg}`].filter(Boolean).join("  ·  "), PAD, 158);
  for (const { l, rows, lh, y, block } of laid) {
    if (l.band) { x.fillStyle = l.band; x.fillRect(PAD - 16, y, W - PAD * 2 + 32, block); }
    x.font = font(l); x.fillStyle = l.color ?? INK;
    rows.forEach((t, i) => x.fillText(t, PAD + (l.band ? 0 : 0), y + (l.band ? 10 : 0) + lh * (i + 1) - lh * 0.3));
    if (l.right) { x.textAlign = "right"; x.fillText(l.right, W - PAD, y + (l.band ? 10 : 0) + lh * 0.7); x.textAlign = "left"; }
  }
  const qy = h - QR - 70;
  x.strokeStyle = "#E5D9C3"; x.beginPath(); x.moveTo(PAD, qy - 20); x.lineTo(W - PAD, qy - 20); x.stroke();
  const q = document.createElement("canvas"); await QRCode.toCanvas(q, reportUrl, { margin: 1, width: QR });
  x.drawImage(q, PAD, qy, QR, QR);
  x.fillStyle = INK; x.font = "700 28px system-ui, sans-serif"; x.fillText("Scan for the full record", PAD + QR + 30, qy + 70);
  x.font = "400 24px system-ui, sans-serif"; x.fillStyle = MUTED;
  x.fillText("photos, weight, purity test, report", PAD + QR + 30, qy + 110);
  x.fillText("and every change, with the shop's signature", PAD + QR + 30, qy + 145);
  x.font = "400 20px system-ui, sans-serif"; x.fillText(`Made with Kasauti · ${day(new Date())}`, PAD, h - 28);
  return cv;
}

/** Phone: opens the Share menu with the picture (pick WhatsApp). Laptop: downloads it and opens WhatsApp Web. */
export async function shareReceipt(d: any, reportUrl: string, phone?: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const cv = await receiptCanvas(d, reportUrl);
  const blob: Blob = await new Promise(res => cv.toBlob(b => res(b!), "image/png"));
  const file = new File([blob], `Kasauti receipt ${d.id}.png`, { type: "image/png" });
  const text = `Kasauti receipt, deal ${d.id}. Full record with photos and the jeweller's voice verdict: ${reportUrl}`;
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return "shared"; }
    catch (e: any) { if (e?.name === "AbortError") return "cancelled"; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  if (phone) window.open(`https://wa.me/91${phone}?text=${encodeURIComponent(`${text} (receipt image attached)`)}`, "_blank");
  return "downloaded";
}
