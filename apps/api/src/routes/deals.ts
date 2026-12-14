// Deals from a customer's profile: Old gold exchange (sell, or exchange for new jewellery) and Gold loan (pledge).
// Rules: weight, size and test results come from photos and reports (no typing); "no test, no gold";
// the customer (or her family co-pilot) agrees by OTP twice; demo readings are labelled SIMULATED.
import { Hono } from "hono";
import type { AppEnv, Env, Shop } from "../env";
import { secretOf } from "../env";
import type { Sql } from "../db/client";
import { HttpError, PHONE_RE, cleanPhone, text } from "../lib/http";
import { hmac, safeEqual, randomId } from "../lib/crypto";
import { saveFile, filesOf, logEvent, eventsOf } from "../lib/evidence";
import { readPhoto } from "../services/vision";
import { sendOtp, newCode, sha256, OTP_MINUTES } from "../services/otp";
import { parseDec, fmtMg, fmtBp, fmtPaise, abs, mg as parseMg } from "../domain/units";
import { GRADES, HUID_RE, normHuid, karatToBp } from "../domain/gold";
import { oldGold, newItem, exchangeBalance } from "../domain/exchange";
import { pledge } from "../domain/loan";
import { measure } from "../domain/measure";
import { ageOn } from "../domain/people";
import { EVIDENCE } from "../domain/evidence";

const SAME_PIECE_TOL_MG = 20n;   // weighed again: within 0.020 g
const BIS_TOL_MG = 50n;          // against the weight recorded at hallmarking
const MAX_PHOTOS = 6;
const SCALE_DAYS = 30;

export const SIM: Record<string, any> = {
  bill: { shop: "Sri Ram Jewellers, Ranchi", date: "2015-11-02", karat: "22K", item: "bangle", weightG: 10.2 },
  weight: { grams: 10.24 }, less: { grams: 0.2 },
  bis: { huid: "3718G7", articleType: "ring", purity: "18K750", grossWeightG: 3.57, hallmarkDate: "2026-12-01", ahc: "Sri Sai Hallmarking", jewellerReg: "5890185128" },
  report: { purityPct: 83.4, reportNo: "DEMO-0001", lab: "Demo testing lab", date: "2026-12-14" },
  after: { grams: 10.235 }, release_weight: { grams: 10.236 },
};

const needsDocs = (mode: string) => mode === "sell" || mode === "pledge";

type Deal = { row: any; data: any };
async function load(sql: Sql, shopId: string | null, id: string): Promise<Deal> {
  const [row] = shopId ? await sql`select * from deals where id = ${id} and shop_id = ${shopId}` : await sql`select * from deals where id = ${id}`;
  if (!row) throw new HttpError(404, "deal not found");
  return { row, data: row.data ?? {} };
}
async function save(sql: Sql, id: string, data: any) { await sql`update deals set data = ${sql.json(data)}, updated_at = now() where id = ${id}`; }
const owner = (id: string) => ({ type: "deal", id });
function assertOpen(row: any) {
  if (["closed", "released", "stopped"].includes(row.status)) throw new HttpError(409, "this deal is closed");
  if (row.paused) throw new HttpError(409, "paused by the family co-pilot: they can resume it from their link, or you can stop the deal");
}

export async function customerOf(sql: Sql, id: string) {
  const [cu] = await sql`select * from customers where id = ${id}`;
  return cu;
}

/** What must be done before each OTP, shown on screen as a checklist. */
export function checklist(row: any, data: any, cu: any) {
  const docs = needsDocs(row.mode);
  const age = cu?.dob ? ageOn(new Date(cu.dob).toISOString(), new Date().toISOString()) : null;
  const otp1: [string, boolean][] = [
    [`Customer ID (Aadhaar / PAN) on file${docs ? "" : " (optional for exchange)"}`, !docs || !!cu?.dob],
    ["Customer is 18 or older", age === null ? !docs : age >= 18],
    [`Old bill read${docs ? "" : " (optional for exchange)"}`, !docs || !!data.bill],
    ["At least 2 photos of the piece", (data.photos ?? 0) >= 2],
    ...(row.mode === "pledge" ? [["Short video of the piece", !!data.video] as [string, boolean]] : []),
  ];
  const t = data.test;
  const testDone = !!t && (t.method === "self" ? (data.selfPhotos ?? 0) >= 2 && !!data.voice : true);
  const otp2: [string, boolean][] = [
    ["First OTP approved", !!data.otp1At],
    ["Weight read from the scale photo", !!data.weight?.grossMg],
    ["Length, width and height measured on the Kasauti QR scale", !!data.size?.mm?.length && !!data.size?.mm?.width && !!data.size?.mm?.height],
    ["Purity test recorded with its evidence", testDone],
    ...(data.sentOut ? [["Piece back from testing and its weight matches", data.afterCheck?.ok === true] as [string, boolean]] : []),
    ...(row.mode === "exchange" ? [["New jewellery added", !!data.newItem] as [string, boolean]] : []),
    ...(row.mode !== "pledge" ? [["Payment mode chosen", !!data.payment] as [string, boolean]] : []),
  ];
  return { otp1, otp2, otp1Ready: otp1.every(x => x[1]) && !data.blocked, otp2Ready: otp2.every(x => x[1]), minor: age !== null && age < 18 };
}

function compute(row: any, data: any, shop: Shop) {
  const net = BigInt(data.weight.grossMg) - BigInt(data.weight.lessMg ?? 0);
  if (net <= 0n) throw new HttpError(400, "net weight must be above zero");
  const purity = BigInt(data.test.purityBp);
  const rate24 = row.mode === "exchange" ? BigInt(data.rates.buy24) : BigInt(data.rates.buy24);
  const og = oldGold({ netMg: net, purityBp: purity, rate24, meltLossMgPerG: BigInt(shop.melt_loss_mg_per_g), refiningBp: BigInt(shop.refining_bp), marginBp: BigInt(shop.margin_bp) });
  const out: any = {
    at: new Date().toISOString(), rate24: fmtPaise(rate24), rateSetAt: data.rates.setAt, netMg: fmtMg(net), purity: fmtBp(purity),
    evidence: EVIDENCE[data.test.method as keyof typeof EVIDENCE]?.label, evidenceNote: EVIDENCE[data.test.method as keyof typeof EVIDENCE]?.note ?? null,
    old: { gold: fmtPaise(og.gold), payout: fmtPaise(og.payout), payoutOfGold: fmtBp(og.payoutOfGoldBp), lines: og.lines.map(l => ({ key: l.key, label: l.label, amount: fmtPaise(l.paise) })) },
  };
  if (row.mode === "exchange") {
    const n = newItem({ netMg: BigInt(data.newItem.netMg), purityBp: BigInt(data.newItem.purityBp), makingBp: BigInt(data.newItem.makingBp), rate24: BigInt(data.rates.sell24) });
    const bal = exchangeBalance(n.total, og.payout);
    out.newItem = { name: data.newItem.name, huid: data.newItem.huid, netMg: fmtMg(BigInt(data.newItem.netMg)), purity: fmtBp(BigInt(data.newItem.purityBp)), rate24: fmtPaise(BigInt(data.rates.sell24)), gold: fmtPaise(n.gold), makingPct: fmtBp(BigInt(data.newItem.makingBp)), making: fmtPaise(n.making), gst: fmtPaise(n.gst), total: fmtPaise(n.total) };
    out.balance = { amount: fmtPaise(abs(bal)), who: bal >= 0n ? "customer pays the shop" : "shop pays the customer" };
  } else if (row.mode === "sell") {
    out.balance = { amount: fmtPaise(og.payout), who: "shop pays the customer" };
  } else {
    const p = pledge({ goldValue: og.gold, ltvBp: BigInt(shop.ltv_bp), interestBpMonth: BigInt(shop.interest_bp_month), termMonths: data.loanMonths, requested: data.requestedPaise ? BigInt(data.requestedPaise) : undefined });
    const due = new Date(); due.setMonth(due.getMonth() + data.loanMonths);
    out.loan = { goldValue: fmtPaise(og.gold), ltvPct: fmtBp(BigInt(shop.ltv_bp)), max: fmtPaise(p.max), principal: fmtPaise(p.principal), principalPaise: p.principal.toString(), interestPctMonth: fmtBp(BigInt(shop.interest_bp_month)), perMonth: fmtPaise(p.perMonth), months: data.loanMonths, dueAtTerm: fmtPaise(p.dueAtTerm), dueDate: due.toISOString().slice(0, 10) };
    out.balance = { amount: out.loan.principal, who: "shop lends the customer" };
  }
  // the old bill's claim next to the test, with the original seller named when the test is lower
  if (data.bill?.claimBp) {
    const claim = BigInt(data.bill.claimBp), diff = claim - purity;
    out.claim = { shop: data.bill.shop, date: data.bill.date, karat: data.bill.karat, claimed: fmtBp(claim), tested: fmtBp(purity), lowerBy: diff > 0n ? fmtBp(diff) : null };
  }
  if (data.simulated?.length) out.simulated = data.simulated;
  return out;
}

// Canonical JSON (keys sorted) so the signature survives Postgres jsonb reordering keys.
const canon = (v: any): string => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v ?? null);
export const signingString = (row: any, signed: unknown, result: unknown) => `kasauti-deal-v1|${row.id}|${row.shop_id}|${new Date(row.created_at).toISOString()}|${canon(signed)}|${canon(result)}`;

function summary(row: any, data: any, result: any) {
  return [
    data.weight?.grossMg && `Weight ${fmtMg(BigInt(data.weight.grossMg))} g gross${data.weight.lessMg ? `, ${fmtMg(BigInt(data.weight.lessMg))} g stones/dirt` : ""}`,
    data.size && `Size ${Object.entries(data.size.mm).map(([k, v]) => `${k} ${v} mm`).join(", ")}`,
    data.huid && `HUID ${data.huid.huid} (BIS: ${data.huid.purity ?? "?"}, ${data.huid.grossWeightG ?? "?"} g)`,
    data.bill && `Old bill: ${data.bill.shop ?? "shop not read"}, ${data.bill.karat ?? "karat not read"}`,
    data.estimate && `Rough estimate (unverified): Rs ${data.estimate.low} to Rs ${data.estimate.high}`,
    data.test && `Purity ${fmtBp(BigInt(data.test.purityBp))}% by ${EVIDENCE[data.test.method as keyof typeof EVIDENCE]?.label}`,
    result && `${result.balance.who}: Rs ${result.balance.amount}`,
  ].filter(Boolean).join("\n");
}

export const sectionName = (mode: string) => mode === "pledge" ? "gold loan" : mode === "sell" ? "old gold sale" : "old gold exchange";

export async function dealView(sql: Sql, env: Env, shop: Shop, id: string) {
  const { row, data } = await load(sql, shop.id, id);
  const cu = await customerOf(sql, row.customer_id);
  return {
    id: row.id, section: row.section, mode: row.mode, status: row.status, paused: row.paused, otpChannel: row.otp_channel, otpPurpose: row.otp_purpose,
    customer: { id: cu.id, name: cu.name, phone: cu.phone, address: cu.address, idDoc: cu.id_doc_type ? { type: cu.id_doc_type, last4: cu.id_last4, dob: cu.dob } : null },
    copilot: row.copilot_name ? { name: row.copilot_name, phone: row.copilot_phone } : null,
    data, result: row.result, signed: !!row.signature, viewKey: row.view_key, copilotKey: row.copilot_key, isDemo: shop.is_demo,
    files: await filesOf(sql, env, "deal", id), customerFiles: await filesOf(sql, env, "customer", cu.id, ["id_doc"]), events: await eventsOf(sql, "deal", id),
    checklist: checklist(row, data, cu), createdAt: row.created_at,
  };
}

export const deals = new Hono<AppEnv>();

deals.post("/", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const b = await c.req.json().catch(() => ({}));
  const mode = String(b.mode ?? "");
  if (!["sell", "exchange", "pledge"].includes(mode)) throw new HttpError(400, "choose sell, exchange or gold loan", "mode");
  const cu = await customerOf(sql, String(b.customerId ?? ""));
  if (!cu || cu.shop_id !== shop.id) throw new HttpError(404, "customer not found");
  if (shop.sell_rate24_paise == null || shop.buy_rate24_paise == null) throw new HttpError(409, "set today's rates in Settings first");
  const channel = b.otpChannel === "sms" ? "sms" : "whatsapp";
  let cpName: string | null = null, cpPhone: string | null = null;
  if (b.copilot) {
    cpName = text(b.copilot.name, 80); cpPhone = cleanPhone(b.copilot.phone);
    if (!cpName) throw new HttpError(400, "family member's name is required", "copilotName");
    if (!PHONE_RE.test(cpPhone)) throw new HttpError(400, "family member's WhatsApp number must be 10 digits", "copilotPhone");
    if (cpPhone === cu.phone) throw new HttpError(400, "the family member needs a different number from the customer", "copilotPhone");
  }
  const loanMonths = mode === "pledge" ? Number(parseDec(b.loanMonths ?? "6", 0, "loanMonths", { min: 1n, max: 36n })) : undefined;
  const data = {
    itemKind: text(b.itemKind, 40) || "jewellery", photos: 0, simulated: [] as string[], loanMonths,
    copilotRelation: b.copilot ? text(b.copilot.relation, 40) || null : undefined,
    // the day's rates are fixed into the deal when it starts
    rates: { sell24: shop.sell_rate24_paise.toString(), buy24: shop.buy_rate24_paise.toString(), setAt: shop.rate_set_at },
  };
  const id = randomId(10);
  await sql`insert into deals (id, shop_id, customer_id, section, mode, otp_channel, copilot_name, copilot_phone, copilot_key, view_key, data)
    values (${id}, ${shop.id}, ${cu.id}, ${mode === "pledge" ? "loan" : "exchange"}, ${mode}, ${channel}, ${cpName}, ${cpPhone}, ${cpName ? randomId(16) : null}, ${randomId(16)}, ${sql.json(data)})`;
  await logEvent(sql, shop.id, owner(id), "jeweller", "started", `${sectionName(mode)}; OTP by ${channel}${cpName ? `; family co-pilot ${cpName}` : "; customer only"}`);
  if (cu.dob && ageOn(new Date(cu.dob).toISOString(), new Date().toISOString()) < 18) {
    await save(sql, id, { ...data, blocked: "Customer is under 18: gold cannot be bought from or pledged by a minor" });
    await logEvent(sql, shop.id, owner(id), "system", "blocked", "customer under 18");
  }
  return c.json({ id }, 201);
});

deals.get("/", async c => {
  const rows = await c.get("sql")`select d.id, d.section, d.mode, d.status, d.paused, d.result, d.data, d.created_at, cu.name as customer
    from deals d join customers cu on cu.id = d.customer_id where d.shop_id = ${c.get("shop").id} order by d.created_at desc limit 300`;
  return c.json(rows.map(r => ({ id: r.id, section: r.section, mode: r.mode, status: r.status, paused: r.paused, customer: r.customer, item: r.data?.itemKind, huid: r.data?.huid?.huid ?? null, netMg: r.result?.netMg ?? null, purity: r.result?.purity ?? null, evidence: r.data?.test?.method ?? null, amount: r.result?.balance?.amount ?? null, who: r.result?.balance?.who ?? null, simulated: !!r.data?.simulated?.length, createdAt: r.created_at })));
});

deals.get("/:id", async c => c.json(await dealView(c.get("sql"), c.env, c.get("shop"), c.req.param("id"))));

// ---------- evidence: every photo, video and voice note goes through here ----------
deals.post("/:id/evidence", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id);
  assertOpen(row);
  const b = await c.req.json().catch(() => ({}));
  const kind = String(b.kind ?? "");
  const simulate = b.simulate === true;
  if (simulate && !shop.is_demo) throw new HttpError(403, "simulated readings are only allowed in the demo shop");
  const afterOtp1 = ["report", "machine_video", "test_photo", "voice", "after"];
  if (afterOtp1.includes(kind) && !data.otp1At) throw new HttpError(409, "the purity test starts only after the first OTP");
  if (["report", "after"].includes(kind) && !data.weight?.grossMg) throw new HttpError(409, "weigh the piece on the scale photo before the purity test");
  if (data.otp2At && !["melt", "release_weight", "release_photo"].includes(kind)) throw new HttpError(409, "the deal is already approved");
  const markSim = () => { if (simulate) data.simulated = [...new Set([...(data.simulated ?? []), kind])]; };
  const read = async (reader: string, file: { mime: string; base64: string }) => simulate ? { ...SIM[kind] } : readPhoto(c.env, reader as any, file.mime, file.base64);
  const src = simulate ? "SIMULATED" : "read from photo";
  const meta: any = { simulated: simulate };

  if (kind === "scale") {
    // 1) the QR must be a Kasauti scale issued to this shop, signed, unexpired, not withdrawn; 2) only then is the size measured
    const q = /^KSC1\.([A-Z0-9]{10})\.([A-Za-z0-9_-]{16})$/.exec(String(b.qr ?? ""));
    if (!q) throw new HttpError(422, "no Kasauti scale QR found in the photo: use the printed Kasauti scale");
    const [sc] = await sql`select * from scales where id = ${q[1]}`;
    if (!sc || sc.shop_id !== shop.id) throw new HttpError(422, "this scale was not issued to your shop");
    const sig = (await hmac(secretOf(c.env), `kasauti-scale|${sc.id}|${sc.shop_id}|${new Date(sc.expires_at).toISOString()}`)).slice(0, 16);
    if (!safeEqual(sig, q[2])) throw new HttpError(422, "scale QR failed the check: it may be copied or altered");
    if (sc.revoked) throw new HttpError(422, "this scale has been withdrawn; print a new one");
    if (new Date(sc.expires_at) < new Date()) throw new HttpError(422, "this scale has expired; print a new one");
    const pt = (o: any) => ({ x: Number(o?.x), y: Number(o?.y) });
    const which = String(b.measure ?? "top") === "side" ? ["height"] : ["length", "width"];
    const pairs: Record<string, any> = {};
    for (const k of which) { if (!b.points?.[k]) throw new HttpError(400, `mark both ends for ${k}`); pairs[k] = [pt(b.points[k][0]), pt(b.points[k][1])]; }
    let m;
    try { m = measure({ tl: pt(b.corners?.tl), tr: pt(b.corners?.tr), br: pt(b.corners?.br), bl: pt(b.corners?.bl) }, sc.qr_mm, pairs); }
    catch (e: any) { throw new HttpError(422, e.message); }
    data.size = { mm: { ...(data.size?.mm ?? {}), ...m.mm }, scaleId: sc.id, qrMm: sc.qr_mm };
    Object.assign(meta, { scaleId: sc.id, view: which.includes("height") ? "side" : "top", ...m });
    await saveFile(sql, c.env, shop, owner(id), kind, String(b.dataUrl ?? ""), meta);
  } else {
    const file = await saveFile(sql, c.env, shop, owner(id), kind, String(b.dataUrl ?? ""), meta);
    if (kind === "bill") {
      const r: any = await read("bill", file);
      const claim = karatToBp(r?.karat);
      data.bill = { shop: r?.shop ?? null, date: r?.date ?? null, karat: claim ? GRADES[claim.toString()] ?? `${r.karat}` : null, claimBp: claim?.toString() ?? null, item: r?.item ?? null, weightG: r?.weightG ?? null, source: src };
      markSim();
    } else if (kind === "photo") {
      if ((data.photos ?? 0) >= MAX_PHOTOS) throw new HttpError(409, `up to ${MAX_PHOTOS} photos`);
      data.photos = (data.photos ?? 0) + 1;
    } else if (kind === "video") {
      data.video = true;
    } else if (kind === "weight" || kind === "less") {
      const r: any = await read("weight", file);
      if (!(Number(r?.grams) > 0)) throw new HttpError(422, "weight not readable on the display; retake the photo straight on");
      const w = parseMg(Number(r.grams).toFixed(3), "grams");
      data.weight = { ...(data.weight ?? {}), [kind === "weight" ? "grossMg" : "lessMg"]: w.toString(), [`${kind}Source`]: src };
      markSim();
    } else if (kind === "bis") {
      const r: any = await read("bis", file);
      const huid = normHuid(r?.huid);
      if (!HUID_RE.test(huid)) throw new HttpError(422, "HUID not readable on the screenshot; upload the BIS CARE result screen");
      const checks: { ok: boolean; text: string }[] = [];
      if (data.weight?.grossMg && r.grossWeightG) {
        const d = abs(BigInt(data.weight.grossMg) - parseMg(Number(r.grossWeightG).toFixed(3), "bisWeight"));
        checks.push(d <= BIS_TOL_MG ? { ok: true, text: `Weight matches the BIS record (${fmtMg(d)} g difference)` } : { ok: false, text: `Weight differs from the BIS record by ${fmtMg(d)} g: repair, stones or a different piece?` });
      }
      const a = String(r.articleType ?? "").toLowerCase(), k = String(data.itemKind ?? "").toLowerCase();
      if (a && k && !a.includes(k) && !k.includes(a)) checks.push({ ok: false, text: `Article type differs: BIS says ${r.articleType}, the counter says ${data.itemKind}` });
      data.huid = { huid, articleType: r.articleType ?? null, purity: r.purity ?? null, grossWeightG: r.grossWeightG ?? null, hallmarkDate: r.hallmarkDate ?? null, ahc: r.ahc ?? null, jewellerReg: r.jewellerReg ?? null, checks, source: `${src}; not verified with BIS directly` };
      markSim();
    } else if (kind === "report") {
      const r: any = await read("report", file);
      const pct = Number(r?.purityPct);
      if (!(pct >= 37.5 && pct <= 99.99)) throw new HttpError(422, "purity not readable on the report; scan it again");
      const method = simulate ? "simulated" : b.method === "machine" ? "machine" : "lab";
      data.test = { method, measuredBy: b.method === "machine" ? "machine" : "lab", purityBp: parseDec(pct.toFixed(2), 2, "purity").toString(), reportNo: r.reportNo ?? null, lab: r.lab ?? null, date: r.date ?? null, source: src, at: new Date().toISOString() };
      markSim();
    } else if (kind === "machine_video") {
      data.machineVideo = true;
    } else if (kind === "test_photo") {
      data.selfPhotos = (data.selfPhotos ?? 0) + 1;
    } else if (kind === "voice") {
      data.voice = true;
    } else if (kind === "after") {
      const r: any = await read("weight", file);
      if (!(Number(r?.grams) > 0)) throw new HttpError(422, "weight not readable; photograph the scale display with the returned piece");
      const d = abs(parseMg(Number(r.grams).toFixed(3), "grams") - BigInt(data.weight?.grossMg ?? 0));
      data.afterCheck = { grams: Number(r.grams).toFixed(3), diffMg: fmtMg(d), ok: d <= SAME_PIECE_TOL_MG, source: src };
      markSim();
    } else if (kind === "release_weight") {
      if (row.status !== "pledged") throw new HttpError(409, "only a pledged loan can be released");
      const r: any = await read("weight", file);
      const d = abs(parseMg(Number(r?.grams ?? 0).toFixed(3), "grams") - BigInt(data.weight.grossMg));
      data.releaseCheck = { grams: Number(r.grams).toFixed(3), diffMg: fmtMg(d), ok: d <= SAME_PIECE_TOL_MG, source: src };
      markSim();
    } else if (kind === "release_photo") {
      data.releasePhotos = (data.releasePhotos ?? 0) + 1;
    } else if (kind === "melt") {
      data.meltPhotos = (data.meltPhotos ?? 0) + 1;
    } else {
      throw new HttpError(400, "unknown evidence type");
    }
  }
  // Rough estimate from the bill's claimed karat: first on the bill's own weight, then on the weight read from the scale
  const estWeight = data.weight?.grossMg ? BigInt(data.weight.grossMg) - BigInt(data.weight.lessMg ?? 0) : data.bill?.weightG ? parseMg(Number(data.bill.weightG).toFixed(3), "billWeight") : 0n;
  if (["weight", "less", "bill"].includes(kind) && data.bill?.claimBp && estWeight > 0n) {
    const net = estWeight;
    const claim = BigInt(data.bill.claimBp), lo = claim - 417n, hi = claim + 417n > 9990n ? 9990n : claim + 417n;
    const v = (p: bigint) => oldGold({ netMg: net, purityBp: p, rate24: BigInt(data.rates.buy24), meltLossMgPerG: BigInt(shop.melt_loss_mg_per_g), refiningBp: BigInt(shop.refining_bp), marginBp: BigInt(shop.margin_bp) }).payout;
    data.estimate = { low: fmtPaise(v(lo)), high: fmtPaise(v(hi)), lowPct: fmtBp(lo), highPct: fmtBp(hi), basis: `the bill's claimed karat, one karat either way, on ${data.weight?.grossMg ? "the weight read from the scale" : "the weight printed on the bill"}` };
  }
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", `evidence:${kind}`, simulate ? "SIMULATED reading" : null);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/self-test", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  if (!data.otp1At) throw new HttpError(409, "the purity test starts only after the first OTP");
  const b = await c.req.json().catch(() => ({}));
  if (!data.weight?.grossMg) throw new HttpError(409, "weigh the piece on the scale photo before the purity test");
  if ((data.selfPhotos ?? 0) < 2) throw new HttpError(400, "add at least 2 photos of the test (stone, acid, melting)");
  if (!data.voice) throw new HttpError(400, "record the voice note of your judgement");
  const grade = String(b.purityBp ?? "");
  if (!(grade in GRADES)) throw new HttpError(400, "choose the karat you judged", "purity");
  const technique = ["touchstone", "acid", "melt"].includes(b.technique) ? b.technique : "touchstone";
  data.test = { method: "self", technique, purityBp: grade, source: "jeweller's judgement", note: EVIDENCE.self.note, at: new Date().toISOString() };
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", "self-test", `${GRADES[grade]} by ${technique}`);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/sent-out", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  const b = await c.req.json().catch(() => ({}));
  data.sentOut = !!b.sentOut; data.sentBy = b.sentBy === "customer" ? "customer" : "shop";
  if (!data.sentOut) delete data.afterCheck;
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", data.sentOut ? "sent-out-for-test" : "test-in-shop", data.sentOut ? `taken by ${data.sentBy}` : null);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/new-item", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  if (row.mode !== "exchange") throw new HttpError(400, "only for an exchange");
  const b = await c.req.json().catch(() => ({}));
  const grade = String(b.purityBp ?? "");
  if (!(grade in GRADES)) throw new HttpError(400, "choose the new item's purity", "purity");
  const huid = normHuid(b.huid);
  if (huid && !HUID_RE.test(huid)) throw new HttpError(400, "HUID is 6 letters or numbers", "huid");
  data.newItem = { name: text(b.name, 60) || "New jewellery", netMg: parseMg(b.netG, "netG").toString(), purityBp: grade, makingBp: parseDec(b.makingPct, 2, "makingPct", { max: 5000n }).toString(), huid: huid || null };
  await save(sql, id, data);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/payment", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  const b = await c.req.json().catch(() => ({}));
  if (!["cash", "bank", "upi", "adjusted"].includes(b.mode)) throw new HttpError(400, "choose a payment mode");
  data.payment = b.mode; await save(sql, id, data);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/loan-amount", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  if (row.mode !== "pledge") throw new HttpError(400, "only for a gold loan");
  const b = await c.req.json().catch(() => ({}));
  const v = parseDec(b.amount, 2, "amount", { allowEmpty: true });
  data.requestedPaise = v > 0n ? v.toString() : null; await save(sql, id, data);
  return c.json(await dealView(sql, c.env, shop, id));
});

// ---------- OTPs ----------
deals.post("/:id/otp", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  if (data.blocked) throw new HttpError(409, data.blocked);
  const b = await c.req.json().catch(() => ({}));
  const purpose = String(b.purpose ?? "");
  const cu = await customerOf(sql, row.customer_id);
  const ck = checklist(row, data, cu);
  let result = row.result;
  if (purpose === "otp1") { if (!ck.otp1Ready) throw new HttpError(409, "complete the checklist before the first OTP"); if (data.otp1At) throw new HttpError(409, "first OTP already approved"); }
  else if (purpose === "otp2") {
    if (!ck.otp2Ready) throw new HttpError(409, "complete the checklist before the final OTP");
    result = compute(row, data, shop);
    await sql`update deals set result = ${sql.json(result)} where id = ${id}`;
  } else if (purpose === "release") {
    if (row.status !== "pledged") throw new HttpError(409, "only a pledged loan can be released");
    if (!data.releaseCheck?.ok) throw new HttpError(409, "weigh the piece at release first; it must match the pledge");
    if ((data.releasePhotos ?? 0) < 1) throw new HttpError(409, "take a photo of the piece at release");
    const [loan] = await sql`select * from loans where deal_id = ${id}`;
    const { outstandingOf } = await import("./loans");
    const o = await outstandingOf(sql, loan);
    if (o.total > 0n) throw new HttpError(409, `₹${fmtPaise(o.total)} is still due; record the payment first`);
  } else throw new HttpError(400, "unknown OTP");
  const code = newCode();
  await sql`update deals set otp_hash = ${await sha256(`${id}|${code}`)}, otp_purpose = ${purpose}, otp_expires_at = ${new Date(Date.now() + OTP_MINUTES * 60_000)},
    status = ${purpose === "release" ? row.status : purpose} where id = ${id}`;
  const sent = await sendOtp(c.env, row.otp_channel, cu.phone, code);
  await logEvent(sql, shop.id, owner(id), "system", `otp-sent:${purpose}`, `${row.otp_channel}${sent.sent ? "" : " (demo OTP shown on screen)"}`);
  const origin = new URL(c.req.url).origin;
  const what = purpose === "otp1" ? "First approval: the details recorded so far. The purity test starts only after you approve." : purpose === "otp2" ? "Final approval: test result and calculation." : "Gold loan release: confirm you received your piece back.";
  const msg = `${shop.name}: your Kasauti OTP is ${code} (valid ${OTP_MINUTES} minutes). ${what} Share it only if you agree.`;
  const out: any = { purpose, channel: row.otp_channel, sent: sent.sent, how: sent.how, result };
  if (!sent.sent) {
    out.demoOtp = code;
    out.manualLink = row.otp_channel === "sms" ? `sms:+91${cu.phone}?body=${encodeURIComponent(msg)}` : `https://wa.me/91${cu.phone}?text=${encodeURIComponent(msg)}`;
  }
  if (row.copilot_phone && purpose !== "release") {
    const step = purpose === "otp1" ? "Message 1 of 2 (before the purity test)" : "Message 2 of 2 (final approval)";
    const body = `${shop.name}: ${step} for ${cu.name}'s ${sectionName(row.mode)}.\n${summary(row, data, result)}\nSee every photo and reading, pause the deal, or approve it: ${origin}/d/${id}?k=${row.copilot_key}`;
    out.copilotLink = `https://wa.me/91${row.copilot_phone}?text=${encodeURIComponent(body)}`;
    data[purpose === "otp1" ? "copilotMsg1At" : "copilotMsg2At"] = new Date().toISOString();
    await save(sql, id, data);
  }
  return c.json(out);
});

export async function approve(sql: Sql, env: Env, row: any, purpose: string, actor: "customer" | "copilot") {
  await sql.begin(async (tx: any) => {
    const [fresh] = await tx`select * from deals where id = ${row.id} for update`;
    const data = fresh.data;
    if (purpose === "otp1") {
      data.otp1At = new Date().toISOString(); data.otp1By = actor;
      await tx`update deals set data = ${tx.json(data)}, status = 'testing', otp_hash = null, otp_purpose = null, updated_at = now() where id = ${row.id}`;
    } else if (purpose === "otp2") {
      data.otp2At = new Date().toISOString(); data.otp2By = actor;
      const sig = await hmac(secretOf(env), signingString(fresh, data, fresh.result));
      const status = fresh.mode === "pledge" ? "pledged" : "approved";
      await tx`update deals set data = ${tx.json(data)}, signed = ${tx.json(data)}, signature = ${sig}, status = ${status}, otp_hash = null, otp_purpose = null, updated_at = now() where id = ${row.id}`;
      const net = BigInt(data.weight.grossMg) - BigInt(data.weight.lessMg ?? 0), purity = Number(data.test.purityBp);
      const fine = (net * BigInt(purity)) / 10000n;
      const evidence = data.test.method === "simulated" ? "simulated" : data.test.method;
      const bucket = fresh.mode === "pledge" ? "pledged" : "old_unmelted";
      // a piece this shop has seen before (same HUID) is updated, not duplicated
      let [item] = data.huid?.huid ? await tx`update items set bucket = ${bucket}, gross_mg = ${data.weight.grossMg}, net_mg = ${net.toString()}, purity_bp = ${purity},
          purity_evidence = ${evidence}, deal_id = ${row.id}, updated_at = now() where shop_id = ${fresh.shop_id} and huid = ${data.huid.huid} returning id` : [];
      if (!item) [item] = await tx`insert into items (shop_id, description, kind, huid, bis, purity_bp, purity_evidence, gross_mg, net_mg, bucket, source, deal_id)
        values (${fresh.shop_id}, ${`${fresh.mode === "pledge" ? "Pledged" : "Old"} ${data.itemKind}`}, ${data.itemKind}, ${data.huid?.huid ?? null}, ${data.huid ? tx.json(data.huid) : null},
          ${purity}, ${evidence}, ${data.weight.grossMg}, ${net.toString()}, ${bucket}, 'deal', ${row.id}) returning id`;
      if (item) await tx`insert into stock_moves (shop_id, item_id, to_bucket, weight_mg, purity_bp, fine_mg, reason, ref_type, ref_id)
        values (${fresh.shop_id}, ${item.id}, ${bucket}, ${net.toString()}, ${purity}, ${fine.toString()}, ${fresh.mode === "pledge" ? "gold loan pledge" : "old gold bought"}, 'deal', ${row.id})`;
      if (fresh.mode === "exchange" && data.newItem?.huid) {
        const [sold] = await tx`update items set bucket = 'sold', updated_at = now() where shop_id = ${fresh.shop_id} and huid = ${data.newItem.huid} and bucket = 'ready' returning id, net_mg, purity_bp`;
        if (sold) await tx`insert into stock_moves (shop_id, item_id, from_bucket, to_bucket, weight_mg, purity_bp, fine_mg, reason, ref_type, ref_id)
          values (${fresh.shop_id}, ${sold.id}, 'ready', 'sold', ${sold.net_mg}, ${sold.purity_bp}, ${((BigInt(sold.net_mg) * BigInt(sold.purity_bp ?? 0)) / 10000n).toString()}, 'sold in exchange', 'deal', ${row.id})`;
      }
      if (fresh.mode === "pledge") {
        const r = fresh.result.loan;
        await tx`insert into loans (deal_id, shop_id, principal_paise, ltv_bp, interest_bp_month, term_months, due_at)
          values (${row.id}, ${fresh.shop_id}, ${r.principalPaise}, ${Math.round(Number(r.ltvPct) * 100)}, ${Math.round(Number(r.interestPctMonth) * 100)}, ${r.months}, ${r.dueDate})`;
      }
    } else if (purpose === "release") {
      data.releasedAt = new Date().toISOString();
      await tx`update deals set data = ${tx.json(data)}, status = 'released', otp_hash = null, otp_purpose = null, updated_at = now() where id = ${row.id}`;
      await tx`update loans set status = 'released', released_at = now() where deal_id = ${row.id}`;
      const [it] = await tx`update items set bucket = 'returned', updated_at = now() where deal_id = ${row.id} and bucket = 'pledged' returning id, net_mg, purity_bp`;
      if (it) await tx`insert into stock_moves (shop_id, item_id, from_bucket, to_bucket, weight_mg, purity_bp, fine_mg, reason, ref_type, ref_id)
        values (${row.shop_id}, ${it.id}, 'pledged', 'returned', ${it.net_mg}, ${it.purity_bp}, ${((BigInt(it.net_mg) * BigInt(it.purity_bp ?? 0)) / 10000n).toString()}, 'loan released to owner', 'deal', ${row.id})`;
    }
    await tx`insert into events (shop_id, owner_type, owner_id, actor, kind) values (${row.shop_id}, 'deal', ${row.id}, ${actor}, ${`approved:${purpose}`})`;
  });
}

deals.post("/:id/verify", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row } = await load(sql, shop.id, id); assertOpen(row);
  const b = await c.req.json().catch(() => ({}));
  if (!row.otp_hash || !row.otp_purpose) throw new HttpError(409, "no OTP is waiting");
  if (new Date(row.otp_expires_at) < new Date()) throw new HttpError(409, "OTP expired; send a new one");
  if (!safeEqual(await sha256(`${id}|${String(b.otp ?? "").trim()}`), row.otp_hash)) {
    await logEvent(sql, shop.id, owner(id), "system", "otp-wrong");
    throw new HttpError(400, "OTP does not match", "otp");
  }
  await approve(sql, c.env, row, row.otp_purpose, "customer");
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/close", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id);
  if (row.status !== "approved") throw new HttpError(409, "only an approved sale or exchange can be closed");
  await sql`update deals set status = 'closed', updated_at = now() where id = ${id}`;
  await logEvent(sql, shop.id, owner(id), "jeweller", "closed", data.meltPhotos ? `${data.meltPhotos} melting photo(s) attached` : null);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/stop", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row } = await load(sql, shop.id, id);
  if (["closed", "released", "stopped", "approved", "pledged"].includes(row.status)) throw new HttpError(409, "an approved deal cannot be stopped");
  const b = await c.req.json().catch(() => ({}));
  const reason = text(b.reason, 200) || "stopped";
  await sql`update deals set status = 'stopped', paused = false, updated_at = now() where id = ${id}`;
  await logEvent(sql, shop.id, owner(id), "jeweller", "stopped", `${reason}. Piece returned to the customer.`);
  return c.json(await dealView(sql, c.env, shop, id));
});

// ---------- QR scales ----------
export const scales = new Hono<AppEnv>();
scales.post("/", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const id = randomId(10), exp = new Date(Date.now() + SCALE_DAYS * 86_400_000);
  await sql`insert into scales (id, shop_id, qr_mm, expires_at) values (${id}, ${shop.id}, 30, ${exp})`;
  const sig = (await hmac(secretOf(c.env), `kasauti-scale|${id}|${shop.id}|${exp.toISOString()}`)).slice(0, 16);
  return c.json({ id, qr: `KSC1.${id}.${sig}`, qrMm: 30, expiresAt: exp.toISOString(), shopName: shop.name }, 201);
});
scales.get("/", async c => c.json(await c.get("sql")`select id, qr_mm, created_at, expires_at, revoked from scales where shop_id = ${c.get("shop").id} order by created_at desc limit 50`));
scales.post("/:id/withdraw", async c => {
  await c.get("sql")`update scales set revoked = true where id = ${c.req.param("id")} and shop_id = ${c.get("shop").id}`;
  return c.json({ ok: true });
});

export { load as loadDeal };
