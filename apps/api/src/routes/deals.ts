// Deals from a customer's profile: Old gold sale / exchange and Gold loan (pledge).
// A deal holds one or more articles (pieces of jewellery); each article goes through its own steps.
// Rules: weight, size and test results come from photos and reports (no typing); "no test, no gold";
// three consents by OTP: to test (before any testing), to melt (only when melting happens), and the final one;
// any upload can be removed until the final consent; demo readings are labelled SIMULATED.
import { Hono } from "hono";
import type { AppEnv, Env, Shop } from "../env";
import { secretOf } from "../env";
import type { Sql } from "../db/client";
import { HttpError, PHONE_RE, cleanPhone, text } from "../lib/http";
import { hmac, safeEqual, randomId } from "../lib/crypto";
import { saveFile, filesOf, logEvent, eventsOf, removeFile } from "../lib/evidence";
import { readPhoto } from "../services/vision";
import { sendOtp, newCode, sha256, OTP_MINUTES } from "../services/otp";
import { parseDec, fmtMg, fmtBp, fmtPaise, abs, mg as parseMg } from "../domain/units";
import { GRADES, HUID_RE, normHuid, karatToBp, rateAt, tableFrom24, type KaratRates } from "../domain/gold";
import { oldGold, newItem, exchangeBalance } from "../domain/exchange";
import { pledge } from "../domain/loan";
import { measureOnMat, type FoundQr } from "../domain/measure";
import { ageOn } from "../domain/people";
import { EVIDENCE } from "../domain/evidence";
import { karatTable } from "./settings";

const SAME_PIECE_TOL_MG = 20n;   // weighed again: within 0.020 g
const BIS_TOL_MG = 50n;          // against the weight recorded at hallmarking
const FINE_TOL_MG = 3n;          // lab report: fine weight = sample weight x purity, to rounding
const MAX_PER_KIND = 8;
const MAX_ARTICLES = 20;
const SCALE_DAYS = 30;
/** Sample types on lab reports that mean the gold was melted (RAWA granules, DHELA lump, bar). */
export const MELTED_SAMPLE = /rawa|dhela|dhel|bar\b|lump|melt|gatti|pasa|lagdi/i;

export const SIM: Record<string, any> = {
  bill: { shop: "Sri Ram Jewellers, Ranchi", date: "2015-11-02", karat: "22K", item: "bangle", weightG: 10.2 },
  weight: { grams: 10.24 }, less: { grams: 0.2 },
  bis: { huid: "3718G7", articleType: "ring", purity: "18K750", grossWeightG: 3.57, hallmarkDate: "2026-12-01", ahc: "Sri Sai Hallmarking", jewellerReg: "5890185128" },
  report: { lab: "Demo Testing Centre", address: "Upper Bazar, Ranchi", reportNo: "DEMO-0001", date: null, time: "12:00", sampleType: "ORNAMENT", sampleWeightG: 10.04, purityPct: 83.4, karat: 20.02, fineG: 8.373, elements: [{ name: "Silver", pct: 9.1 }, { name: "Copper", pct: 7.5 }] },
  after: { grams: 10.235 }, release_weight: { grams: 10.236 },
  voice: { transcript: "SIMULATED voice note: kasauti par ghisa, 22 carat, 91.6 percent", purityPct: 91.6, karat: 22, technique: "touchstone" },
};

/** "22K916" / "18K750" (BIS CARE) -> basis points, or null. */
export const hallmarkBp = (p: unknown) => { const m = /(\d{3})\s*$/.exec(String(p ?? "").replace(/[^0-9K]/gi, "")); const v = m ? Number(m[1]) : 0; return v >= 375 && v <= 999 ? String(v * 10) : null; };
const KARAT_BP: Record<number, string> = { 24: "9990", 22: "9160", 20: "8330", 18: "7500", 14: "5850", 9: "3750" };

const docsMandatory = () => false;                   // ID (Aadhaar / PAN): optional in the prototype (team decision); without it the age is not checked
const billMandatory = (mode: string) => mode === "pledge"; // old bill: optional for sale and exchange; loan still to be decided, kept required

type Deal = { row: any; data: any };
async function load(sql: Sql, shopId: string | null, id: string): Promise<Deal> {
  const [row] = shopId ? await sql`select * from deals where id = ${id} and shop_id = ${shopId}` : await sql`select * from deals where id = ${id}`;
  if (!row) throw new HttpError(404, "deal not found");
  return { row, data: upgrade(row.data ?? {}) };
}
/** Deals recorded before several pieces per deal: their single piece becomes piece 1, their 24K rates a karat table. */
function upgrade(data: any) {
  if (!data.articles) {
    const a: any = { id: "A1", kind: data.itemKind ?? "jewellery" };
    for (const k of ["bill", "huid", "weight", "test", "sentOut", "sentBy", "afterCheck", "releaseCheck"]) if (data[k] !== undefined) { a[k] = data[k]; delete data[k]; }
    if (data.size) { a.size = { mm: data.size.mm, scaleId: data.size.scaleId, files: {} }; delete data.size; }
    delete data.estimate;
    data.articles = [a]; data.nextArticle = 1; data.meltConsents = data.meltConsents ?? [];
  }
  for (const a of data.articles) if (a.test && !a.tests) { a.test = { id: "T0", ...a.test }; a.tests = [a.test]; }
  if (data.rates && !data.rates.table && data.rates.buy24) data.rates = { table: tableFrom24(BigInt(data.rates.buy24), BigInt(data.rates.sell24)), setAt: data.rates.setAt };
  return data;
}
async function save(sql: Sql, id: string, data: any) {
  data.itemKind = (data.articles ?? []).map((a: any) => a.kind).join(", ") || "jewellery";
  await sql`update deals set data = ${sql.json(data)}, updated_at = now() where id = ${id}`;
}
const owner = (id: string) => ({ type: "deal", id });
function assertOpen(row: any) {
  if (["closed", "released", "stopped"].includes(row.status)) throw new HttpError(409, "this deal is closed");
  if (row.paused) throw new HttpError(409, "paused by the family co-pilot: they can resume it from their link, or you can stop the deal");
}
function articleOf(data: any, id: unknown) {
  const a = (data.articles ?? []).find((x: any) => x.id === String(id ?? ""));
  if (!a) throw new HttpError(400, "choose which jewellery this is for");
  return a;
}
export const articleLabel = (data: any, a: any) => `${(data.articles ?? []).indexOf(a) + 1}. ${a.kind[0].toUpperCase()}${a.kind.slice(1)}`;
/** A piece can be tested more than once (e.g. shop check, then lab). Every test is kept; the newest is used for the bill until the jeweller chooses another. */
function addTest(data: any, a: any, t: any) {
  data.nextTest = (data.nextTest ?? 0) + 1;
  const test = { id: `T${data.nextTest}`, ...t };
  a.tests = [...(a.tests ?? []), test];
  a.test = test;
  return test;
}
function dropTest(a: any, pred: (t: any) => boolean) {
  a.tests = (a.tests ?? []).filter((t: any) => !pred(t));
  if (a.test && pred(a.test)) { if (a.tests.length) a.test = a.tests[a.tests.length - 1]; else delete a.test; }
}
const meltApproved = (data: any, aid: string) => (data.meltConsents ?? []).some((m: any) => m.articleIds.includes(aid));

export async function customerOf(sql: Sql, id: string) {
  const [cu] = await sql`select * from customers where id = ${id}`;
  return cu;
}

type F = { kind: string; meta: any };
/** How many uploads of each kind an article has (counted from the files, so a removed upload no longer counts). */
export const countsOf = (files: F[], aid: string) => {
  // uploads from before several pieces per deal have no piece id: they belong to piece 1
  const n = (k: string) => files.filter(f => f.kind === k && (f.meta?.articleId ?? "A1") === aid).length;
  return { photos: n("photo"), video: n("video"), views: n("view"), selfPhotos: n("test_photo"), voice: n("voice"), machineVideo: n("machine_video"), releasePhotos: n("release_photo"), meltPhotos: n("melt") };
};

/** What must be done before each consent, shown on screen as a checklist. */
export function checklist(row: any, data: any, cu: any, files: F[]) {
  const age = cu?.dob ? ageOn(new Date(cu.dob).toISOString(), new Date().toISOString()) : null;
  const arts: any[] = data.articles ?? [];
  const otp1: [string, boolean][] = [
    ...(docsMandatory() ? [["Customer ID (Aadhaar / PAN) on file", !!cu?.dob] as [string, boolean]] : []),
    // age can only be checked from an ID; without one the deal goes on and the report says the age was not checked
    ...(age !== null ? [["Customer is 18 or older", age >= 18] as [string, boolean]] : []),
    ["At least one piece of jewellery added", arts.length > 0],
  ];
  for (const a of arts) {
    const n = countsOf(files, a.id), L = articleLabel(data, a);
    if (billMandatory(row.mode)) otp1.push([`${L}: old bill`, !!a.bill]);
    otp1.push([`${L}: weight from the scale photo`, !!a.weight?.grossMg]);
    // gold loan: photos from different sides and a video; old gold sale / exchange: the mat photo is the piece's photo
    if (row.mode === "pledge") otp1.push([`${L}: at least 2 photos and a video`, n.photos >= 2 && n.video > 0]);
    otp1.push([`${L}: length and width on the Kasauti mat`, !!a.size?.mm?.length && !!a.size?.mm?.width]);
  }
  const result: [string, boolean][] = [["Customer agreed to testing (OTP)", !!data.otp1At]];
  for (const a of arts) {
    const n = countsOf(files, a.id), L = articleLabel(data, a), t = a.test;
    const testDone = !!t && (t.method === "self" || t.measuredBy === "self" ? n.voice > 0 : t.measuredBy === "machine" && t.method !== "simulated" ? n.machineVideo > 0 : true);
    result.push([`${L}: purity checked, result chosen for the bill`, testDone]);
    if (t?.sentOut) result.push([`${L}: back from the lab, weight matches`, t.afterCheck?.ok === true]);
  }
  const otp2: [string, boolean][] = [["Customer accepted the purity result (OTP)", !!data.resultAt]];
  if (row.mode === "exchange") otp2.push(["New jewellery added", !!data.newItem]);
  if (row.mode !== "pledge") otp2.push(["Payment mode chosen", !!data.payment]);
  return {
    otp1, result, otp2,
    otp1Ready: otp1.every(x => x[1]) && !data.blocked, resultReady: result.every(x => x[1]), otp2Ready: otp2.every(x => x[1]),
    minor: age !== null && age < 18,
  };
}

function compute(row: any, data: any, shop: Shop) {
  const table: KaratRates = data.rates.table;
  const opts = { meltLossMgPerG: BigInt(shop.melt_loss_mg_per_g), refiningBp: BigInt(shop.refining_bp), marginBp: BigInt(shop.margin_bp) };
  let goldSum = 0n, payoutSum = 0n;
  const articles = (data.articles ?? []).map((a: any) => {
    const net = BigInt(a.weight.grossMg) - BigInt(a.weight.lessMg ?? 0);
    if (net <= 0n) throw new HttpError(400, `${articleLabel(data, a)}: net weight must be above zero`);
    const purity = BigInt(a.test.purityBp);
    const r = rateAt(table, "buy", purity);
    const og = oldGold({ netMg: net, purityBp: purity, rate: r.rate, basis: r.basis, ...opts });
    goldSum += og.gold; payoutSum += og.payout;
    const ev = EVIDENCE[a.test.method as keyof typeof EVIDENCE];
    const out: any = {
      id: a.id, label: articleLabel(data, a), huid: a.huid?.huid ?? null, netMg: fmtMg(net), purity: fmtBp(purity), evidence: ev?.label, evidenceNote: ev?.note ?? null,
      rate: fmtPaise(r.rate), basis: r.basis, gold: fmtPaise(og.gold), payout: fmtPaise(og.payout), payoutOfGold: fmtBp(og.payoutOfGoldBp),
      lines: og.lines.map(l => ({ key: l.key, label: l.label, amount: fmtPaise(l.paise) })), reportChecks: a.test.checks ?? null,
    };
    // the old bill's claim next to the test, with the original seller named when the test is lower
    if (a.bill?.claimBp) {
      const claim = BigInt(a.bill.claimBp), diff = claim - purity;
      out.claim = { shop: a.bill.shop, date: a.bill.date, karat: a.bill.karat, claimed: fmtBp(claim), tested: fmtBp(purity), lowerBy: diff > 0n ? fmtBp(diff) : null };
    }
    return out;
  });
  const res: any = { at: new Date().toISOString(), rateSetAt: data.rates.setAt, articles, old: { gold: fmtPaise(goldSum), payout: fmtPaise(payoutSum) } };
  if (row.mode === "exchange") {
    const N = data.newItem, r = rateAt(table, "sell", BigInt(N.purityBp));
    const n = newItem({ netMg: BigInt(N.netMg), makingBp: BigInt(N.makingBp), rate: r.rate });
    const bal = exchangeBalance(n.total, payoutSum);
    res.newItem = { name: N.name, huid: N.huid, netMg: fmtMg(BigInt(N.netMg)), purity: fmtBp(BigInt(N.purityBp)), karat: GRADES[N.purityBp], rate: fmtPaise(r.rate), gold: fmtPaise(n.gold), makingPct: fmtBp(BigInt(N.makingBp)), making: fmtPaise(n.making), gst: fmtPaise(n.gst), total: fmtPaise(n.total) };
    res.balance = { amount: fmtPaise(abs(bal)), who: bal >= 0n ? "customer pays the shop" : "shop pays the customer" };
  } else if (row.mode === "sell") {
    res.balance = { amount: fmtPaise(payoutSum), who: "shop pays the customer" };
  } else {
    const p = pledge({ goldValue: goldSum, ltvBp: BigInt(shop.ltv_bp), interestBpMonth: BigInt(shop.interest_bp_month), termMonths: data.loanMonths, requested: data.requestedPaise ? BigInt(data.requestedPaise) : undefined });
    const due = new Date(); due.setMonth(due.getMonth() + data.loanMonths);
    res.loan = { goldValue: fmtPaise(goldSum), ltvPct: fmtBp(BigInt(shop.ltv_bp)), max: fmtPaise(p.max), principal: fmtPaise(p.principal), principalPaise: p.principal.toString(), interestPctMonth: fmtBp(BigInt(shop.interest_bp_month)), perMonth: fmtPaise(p.perMonth), months: data.loanMonths, dueAtTerm: fmtPaise(p.dueAtTerm), dueDate: due.toISOString().slice(0, 10) };
    res.balance = { amount: res.loan.principal, who: "shop lends the customer" };
  }
  if (data.simulated?.length) res.simulated = data.simulated;
  return res;
}

// Canonical JSON (keys sorted) so the signature survives Postgres jsonb reordering keys.
const canon = (v: any): string => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v ?? null);
export const signingString = (row: any, signed: unknown, result: unknown) => `kasauti-deal-v1|${row.id}|${row.shop_id}|${new Date(row.created_at).toISOString()}|${canon(signed)}|${canon(result)}`;

function summary(data: any, result: any) {
  const lines = (data.articles ?? []).map((a: any) => [
    articleLabel(data, a),
    a.weight?.grossMg && `${fmtMg(BigInt(a.weight.grossMg))} g`,
    a.size?.mm?.length && `${a.size.mm.length} x ${a.size.mm.width} mm`,
    a.huid && `HUID ${a.huid.huid}`,
    a.test && `${fmtBp(BigInt(a.test.purityBp))}% (${EVIDENCE[a.test.method as keyof typeof EVIDENCE]?.label})`,
  ].filter(Boolean).join(", "));
  if (result) lines.push(`${result.balance.who}: Rs ${result.balance.amount}`);
  return lines.join("\n");
}

export const sectionName = (mode: string) => mode === "pledge" ? "gold loan" : mode === "sell" ? "old gold sale" : "old gold exchange";

export async function dealView(sql: Sql, env: Env, shop: Shop, id: string) {
  const { row, data } = await load(sql, shop.id, id);
  const cu = await customerOf(sql, row.customer_id);
  const files = await filesOf(sql, env, "deal", id);
  const removable = !data.otp2At || row.status === "pledged" || row.status === "approved";
  return {
    id: row.id, section: row.section, mode: row.mode, status: row.status, paused: row.paused, otpChannel: row.otp_channel, otpPurpose: row.otp_purpose,
    customer: { id: cu.id, name: cu.name, phone: cu.phone, address: cu.address, idDoc: cu.id_doc_type ? { type: cu.id_doc_type, last4: cu.id_last4, dob: cu.dob ? new Date(cu.dob).toISOString().slice(0, 10) : null } : null },
    copilot: row.copilot_name ? { name: row.copilot_name, phone: row.copilot_phone } : null,
    data: { ...data, articles: (data.articles ?? []).map((a: any) => ({ ...a, label: articleLabel(data, a), counts: countsOf(files, a.id), meltApproved: meltApproved(data, a.id) })) },
    result: row.result, signed: !!row.signature, viewKey: row.view_key, copilotKey: row.copilot_key, isDemo: shop.is_demo, removable,
    shop: { name: shop.name, city: (shop as any).city, gstin: (shop as any).gstin, bisReg: (shop as any).bis_reg, phone: (shop as any).phone },
    files, customerFiles: await filesOf(sql, env, "customer", cu.id, ["id_doc"]), events: await eventsOf(sql, "deal", id),
    concerns: (await sql`select k.id, k.file_id, k.message, k.reply, k.replied_at, k.created_at, a.name from concerns k join customer_accounts a on a.id = k.account_id where k.deal_id = ${id} order by k.created_at`)
      .map((k: any) => ({ id: k.id, fileId: k.file_id, message: k.message, reply: k.reply, repliedAt: k.replied_at, at: k.created_at, by: k.name })),
    checklist: checklist(row, data, cu, files), createdAt: row.created_at,
  };
}

const KINDS = ["ring", "chain", "bangle", "necklace", "earrings", "pendant", "anklet", "coin", "bracelet", "mangalsutra", "nose pin", "other"];
const kindOf = (v: unknown) => { const k = text(v, 30).toLowerCase(); return KINDS.includes(k) ? k : k || "jewellery"; };
const newArticle = (data: any, kind: unknown) => { data.nextArticle = (data.nextArticle ?? 0) + 1; return { id: `A${data.nextArticle}`, kind: kindOf(kind) }; };

export const deals = new Hono<AppEnv>();

deals.post("/", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const b = await c.req.json().catch(() => ({}));
  const mode = String(b.mode ?? "");
  if (!["sell", "exchange", "pledge"].includes(mode)) throw new HttpError(400, "choose sell, exchange or gold loan", "mode");
  const cu = await customerOf(sql, String(b.customerId ?? ""));
  if (!cu || cu.shop_id !== shop.id) throw new HttpError(404, "customer not found");
  const table = karatTable(shop);
  if (!table) throw new HttpError(409, "set today's rates in Settings first");
  if (docsMandatory() && !cu.dob) throw new HttpError(409, "add the customer's Aadhaar / PAN on the profile first: it is required for every deal");
  const channel = b.otpChannel === "sms" ? "sms" : "whatsapp";
  let cpName: string | null = null, cpPhone: string | null = null;
  if (b.copilot) {
    cpName = text(b.copilot.name, 80); cpPhone = cleanPhone(b.copilot.phone);
    if (!cpName) throw new HttpError(400, "family member's name is required", "copilotName");
    if (!PHONE_RE.test(cpPhone)) throw new HttpError(400, "family member's WhatsApp number must be 10 digits", "copilotPhone");
    if (cpPhone === cu.phone) throw new HttpError(400, "the family member needs a different number from the customer", "copilotPhone");
  }
  const loanMonths = mode === "pledge" ? Number(parseDec(b.loanMonths ?? "6", 0, "loanMonths", { min: 1n, max: 36n })) : undefined;
  const data: any = {
    simulated: [] as string[], loanMonths, articles: [], meltConsents: [],
    copilotRelation: b.copilot ? text(b.copilot.relation, 40) || null : undefined,
    // the day's karat rates are fixed into the deal when it starts
    rates: { table, setAt: shop.rate_set_at },
  };
  data.articles.push(newArticle(data, b.itemKind));
  const id = randomId(10);
  data.itemKind = data.articles[0].kind;
  await sql`insert into deals (id, shop_id, customer_id, section, mode, otp_channel, copilot_name, copilot_phone, copilot_key, view_key, data)
    values (${id}, ${shop.id}, ${cu.id}, ${mode === "pledge" ? "loan" : "exchange"}, ${mode}, ${channel}, ${cpName}, ${cpPhone}, ${cpName ? randomId(16) : null}, ${randomId(16)}, ${sql.json(data)})`;
  await logEvent(sql, shop.id, owner(id), "jeweller", "started", `${sectionName(mode)}; OTP by ${channel}${cpName ? `; family co-pilot ${cpName}` : "; customer only"}`);
  if (!cu.dob) await logEvent(sql, shop.id, owner(id), "system", "no-id", "ID not provided: age not checked");
  else if (ageOn(new Date(cu.dob).toISOString(), new Date().toISOString()) < 18) {
    await save(sql, id, { ...data, blocked: "Customer is under 18: gold cannot be bought from or pledged by a minor" });
    await logEvent(sql, shop.id, owner(id), "system", "blocked", "customer under 18");
  }
  return c.json({ id }, 201);
});

deals.get("/", async c => {
  const rows = await c.get("sql")`select d.id, d.section, d.mode, d.status, d.paused, d.result, d.data, d.created_at, cu.name as customer
    from deals d join customers cu on cu.id = d.customer_id where d.shop_id = ${c.get("shop").id} order by d.created_at desc limit 300`;
  return c.json(rows.map((r: any) => ({ id: r.id, section: r.section, mode: r.mode, status: r.status, paused: r.paused, customer: r.customer, item: r.data?.itemKind, articles: r.data?.articles?.length ?? 1, huid: r.data?.articles?.find((a: any) => a.huid)?.huid?.huid ?? null, amount: r.result?.balance?.amount ?? null, who: r.result?.balance?.who ?? null, simulated: !!r.data?.simulated?.length, createdAt: r.created_at })));
});

deals.get("/:id", async c => c.json(await dealView(c.get("sql"), c.env, c.get("shop"), c.req.param("id"))));

// ---------- jewellery in the deal ----------
deals.post("/:id/articles", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  assertUnlocked(data, "pieces");
  if (data.otp1At) throw new HttpError(409, "jewellery can be added only before the consent to test; start a new deal for more pieces");
  if ((data.articles ?? []).length >= MAX_ARTICLES) throw new HttpError(409, `up to ${MAX_ARTICLES} pieces in one deal`);
  const b = await c.req.json().catch(() => ({}));
  const a = newArticle(data, b.kind);
  data.articles = [...(data.articles ?? []), a];
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", "jewellery-added", articleLabel(data, a));
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/articles/:aid/remove", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  assertUnlocked(data, "pieces");
  if (data.otp1At) throw new HttpError(409, "after the consent to test, a piece cannot be taken out; stop the deal instead");
  const a = articleOf(data, c.req.param("aid"));
  if (data.articles.length === 1) throw new HttpError(409, "a deal needs at least one piece");
  const label = articleLabel(data, a);
  await sql`update files set deleted_at = now(), deleted_note = 'piece removed from the deal' where owner_type = 'deal' and owner_id = ${id} and meta->>'articleId' = ${a.id} and deleted_at is null`;
  data.articles = data.articles.filter((x: any) => x !== a);
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", "jewellery-removed", label);
  return c.json(await dealView(sql, c.env, shop, id));
});

// ---------- evidence: every photo, video and voice note goes through here ----------
const AFTER_TEST_CONSENT = ["report", "machine_video", "test_photo", "voice", "after"];
/** Which page (step) each kind of upload belongs to. "Next" locks a step; changing a locked step needs the customer's OTP. */
export const STEPS = ["pieces", "bill", "weight", "photos", "mat", "test", "deal"] as const;
export const stepOf = (kind: string) => ({ bill: "bill", bis: "bill", weight: "weight", less: "weight", photo: "photos", video: "photos", scale: "mat", view: "mat", report: "test", machine_video: "test", test_photo: "test", voice: "test", after: "test" } as Record<string, string>)[kind];
function assertUnlocked(data: any, step: string | undefined) {
  if (step && (data.locked ?? []).includes(step)) throw new HttpError(409, "this step is locked; to change it, the customer must allow it by OTP");
  if (step === "test" && data.resultAt) throw new HttpError(409, "the customer already accepted the purity result; to change it, the customer must allow it by OTP");
}

async function verifyMat(sql: Sql, env: Env, shop: Shop, qrs: any[], need4: boolean): Promise<{ scale: any; found: FoundQr[] }> {
  const found: FoundQr[] = []; let scale: any = null;
  for (const q of Array.isArray(qrs) ? qrs.slice(0, 8) : []) {
    const txt = String(q?.text ?? "");
    if (/^KSC1\./.test(txt)) throw new HttpError(422, "this is the old single-QR scale; print the new A4 Kasauti mat from Settings");
    const m = /^KSC2\.([A-Z0-9]{10})\.([1-4])\.([A-Za-z0-9_-]{16})$/.exec(txt);
    if (!m) continue;
    if (!scale || scale.id !== m[1]) {
      const [sc] = await sql`select * from scales where id = ${m[1]}`;
      if (!sc || sc.shop_id !== shop.id) throw new HttpError(422, "this mat was not issued to your shop");
      if (scale && scale.id !== sc.id) throw new HttpError(422, "QRs from two different mats in one photo");
      scale = sc;
    }
    const sig = (await hmac(secretOf(env), `kasauti-mat|${scale.id}|${scale.shop_id}|${new Date(scale.expires_at).toISOString()}|${m[2]}`)).slice(0, 16);
    if (!safeEqual(sig, m[3])) throw new HttpError(422, "a mat QR failed the check: it may be copied or altered");
    const corners = (Array.isArray(q.corners) ? q.corners : []).map((p: any) => ({ x: Number(p?.x), y: Number(p?.y) }));
    if (!found.some(f => f.corner === Number(m[2]))) found.push({ corner: Number(m[2]), corners });
  }
  if (!scale) throw new HttpError(422, "no Kasauti mat QR found in the photo: use the printed A4 Kasauti mat");
  if (scale.revoked) throw new HttpError(422, "this mat has been withdrawn; print a new one");
  if (new Date(scale.expires_at) < new Date()) throw new HttpError(422, "this mat has expired; print a new one");
  if (!scale.print_confirmed_at) throw new HttpError(422, "confirm the printed size of this mat first (Settings, then Kasauti mat: check the 10 cm line with a ruler)");
  if (need4 && found.length < 4) throw new HttpError(422, `only ${found.length} of the 4 corner QRs were found: keep the whole mat in the photo and the corners uncovered`);
  return { scale, found };
}

function reportChecks(r: any, cu: any, data: any, a: any) {
  const checks: { ok: boolean; text: string }[] = [];
  const w = Number(r.sampleWeightG), p = Number(r.purityPct), f = Number(r.fineG);
  if (w > 0 && p > 0 && f > 0) {
    const expect = (w * p) / 100, d = Math.abs(expect - f);
    checks.push(d * 1000 <= Number(FINE_TOL_MG) ? { ok: true, text: `Fine weight adds up: ${w.toFixed(3)} g x ${p.toFixed(2)}% = ${expect.toFixed(3)} g` } : { ok: false, text: `Fine weight does not add up: ${w.toFixed(3)} g x ${p.toFixed(2)}% = ${expect.toFixed(3)} g, report says ${f.toFixed(3)} g` });
  }
  if (r.customerName) {
    const tokens = (s: string) => s.toLowerCase().replace(/[^a-zऀ-ॿ ]/g, " ").split(/\s+/).filter(t => t.length >= 3 && t !== "ji");
    const mine = tokens(cu.name), theirs = tokens(String(r.customerName));
    const same = theirs.some(t => mine.includes(t));
    checks.push(same ? { ok: true, text: `Name on the report matches the customer (${r.customerName})` } : { ok: false, text: `Name on the report is "${r.customerName}", the customer is ${cu.name}` });
  }
  if (r.date && data.otp1At) {
    const rd = String(r.date).slice(0, 10), cd = String(data.otp1At).slice(0, 10);
    checks.push(rd >= cd ? { ok: true, text: `Report dated ${rd}, after the consent to test` } : { ok: false, text: `Report dated ${rd}, before the consent to test (${cd}): an old report?` });
  }
  if (w > 0 && a.weight?.grossMg) {
    const piece = Number(BigInt(a.weight.grossMg)) / 1000;
    checks.push(w <= piece + 0.02 ? { ok: true, text: `Sample ${w.toFixed(3)} g is within the piece's ${piece.toFixed(3)} g` } : { ok: false, text: `Sample ${w.toFixed(3)} g is heavier than the piece (${piece.toFixed(3)} g): a different piece?` });
  }
  return checks;
}

deals.post("/:id/evidence", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id);
  assertOpen(row);
  const b = await c.req.json().catch(() => ({}));
  const kind = String(b.kind ?? "");
  const a = articleOf(data, b.articleId);
  const L = articleLabel(data, a);
  const simulate = b.simulate === true;
  if (simulate && !shop.is_demo) throw new HttpError(403, "simulated readings are only allowed in the demo shop");
  if (AFTER_TEST_CONSENT.includes(kind) && !data.otp1At) throw new HttpError(409, "the purity check starts only after the customer agrees to testing (OTP)");
  if (!(kind === "bis" && !a.huid && data.otp1At && !(data.locked ?? []).includes("test") && !data.resultAt)) assertUnlocked(data, stepOf(kind));
  if (["report", "after", "test_photo", "voice", "machine_video"].includes(kind) && !a.weight?.grossMg) throw new HttpError(409, `${L}: weigh it on the scale photo before the purity test`);
  if (data.otp2At && !["melt", "release_weight", "release_photo"].includes(kind)) throw new HttpError(409, "the deal is already approved");
  if (kind === "melt") {
    if (row.mode === "pledge") throw new HttpError(409, "pledged gold is never melted");
    if (!data.otp2At && !meltApproved(data, a.id)) throw new HttpError(409, `${L}: melting needs the customer's consent to melt (melt OTP) first`);
  }
  const markSim = () => { if (simulate) data.simulated = [...new Set([...(data.simulated ?? []), kind])]; };
  const read = async (reader: string, file: { mime: string; base64: string }) => simulate ? structuredClone(SIM[kind]) : readPhoto(c.env, reader as any, file.mime, file.base64);
  const srcVoice = simulate ? "SIMULATED" : "heard from the voice note";
  const src = simulate ? "SIMULATED" : "read from photo";
  const meta: any = { simulated: simulate, articleId: a.id };
  const limit = async () => {
    const [{ n }] = await sql`select count(*)::int n from files where owner_type = 'deal' and owner_id = ${id} and kind = ${kind} and meta->>'articleId' = ${a.id} and deleted_at is null`;
    if (n >= MAX_PER_KIND) throw new HttpError(409, `up to ${MAX_PER_KIND} of these per piece; remove one first`);
  };

  if (kind === "scale" || kind === "view") {
    // 1) the QRs must belong to a Kasauti mat issued to this shop, signed, unexpired, not withdrawn, print size confirmed
    // 2) only then is the size measured, on the photo flattened through the 4 corner QRs
    const mode = kind === "view" ? "view" : String(b.measure) === "height" ? "height" : "lw";
    const { scale, found } = await verifyMat(sql, c.env, shop, b.qrs, mode !== "view");
    if (mode === "view") {
      await limit();
      Object.assign(meta, { scaleId: scale.id, cornersFound: found.length });
      await saveFile(sql, c.env, shop, owner(id), "view", String(b.dataUrl ?? ""), meta);
    } else {
      const pt = (o: any) => ({ x: Number(o?.x), y: Number(o?.y) });
      const keys = mode === "height" ? ["height"] : ["length", "width"];
      const pairs: Record<string, any> = {};
      for (const k of keys) { if (!b.points?.[k]) throw new HttpError(400, `mark both ends for ${k}`); pairs[k] = [pt(b.points[k][0]), pt(b.points[k][1])]; }
      let m;
      try { m = measureOnMat(found, pairs); } catch (e: any) { throw new HttpError(422, e.message); }
      Object.assign(meta, { scaleId: scale.id, view: mode, ...m });
      const file = await saveFile(sql, c.env, shop, owner(id), "scale", String(b.dataUrl ?? ""), meta);
      // measuring again replaces the earlier photo of the same view
      const prev = a.size?.files?.[mode];
      if (prev) await removeFile(sql, owner(id), prev, "measured again").catch(() => {});
      a.size = { mm: { ...(a.size?.mm ?? {}), ...m.mm }, files: { ...(a.size?.files ?? {}), [mode]: file.id }, scaleId: scale.id };
    }
  } else {
    if (!["photo", "video", "bill", "bis", "weight", "less", "report", "machine_video", "test_photo", "voice", "after", "release_weight", "release_photo", "melt"].includes(kind)) throw new HttpError(400, "unknown evidence type");
    if (["photo", "video", "test_photo", "voice", "machine_video", "release_photo", "melt"].includes(kind)) await limit();
    if (kind.startsWith("release_") && row.status !== "pledged") throw new HttpError(409, "only a pledged loan can be released");
    const file = await saveFile(sql, c.env, shop, owner(id), kind, String(b.dataUrl ?? ""), meta);
    // a photo that cannot be read is not kept, so it can simply be taken again
    try {
      if (kind === "bill") {
        const r: any = await read("bill", file);
        const claim = karatToBp(r?.karat);
        a.bill = { shop: r?.shop ?? null, date: r?.date ?? null, karat: claim ? GRADES[claim.toString()] ?? `${r.karat}` : null, claimBp: claim?.toString() ?? null, item: r?.item ?? null, weightG: r?.weightG ?? null, source: src, fileId: file.id };
        markSim();
      } else if (kind === "weight" || kind === "less") {
        const r: any = await read("weight", file);
        if (!(Number(r?.grams) > 0)) throw new HttpError(422, "weight not readable on the display; retake the photo straight on");
        const w = parseMg(Number(r.grams).toFixed(3), "grams");
        a.weight = kind === "weight" ? { ...(a.weight ?? {}), grossMg: w.toString(), weightSource: src, fileId: file.id } : { ...(a.weight ?? {}), lessMg: w.toString(), lessSource: src, lessFileId: file.id };
        markSim();
      } else if (kind === "bis") {
        const r: any = await read("bis", file);
        const huid = normHuid(r?.huid);
        if (!HUID_RE.test(huid)) throw new HttpError(422, "HUID not readable on the screenshot; upload the BIS CARE result screen");
        const other = data.articles.find((x: any) => x !== a && x.huid?.huid === huid);
        if (other) throw new HttpError(409, `HUID ${huid} is already on ${articleLabel(data, other)}`);
        const checks: { ok: boolean; text: string }[] = [];
        const ak = String(r.articleType ?? "").toLowerCase(), k = String(a.kind ?? "").toLowerCase();
        if (ak && k && !ak.includes(k) && !k.includes(ak)) checks.push({ ok: false, text: `Article type differs: BIS says ${r.articleType}, the counter says ${a.kind}` });
        a.huid = { huid, articleType: r.articleType ?? null, purity: r.purity ?? null, grossWeightG: r.grossWeightG ?? null, hallmarkDate: r.hallmarkDate ?? null, ahc: r.ahc ?? null, jewellerReg: r.jewellerReg ?? null, checks, source: `${src}; not verified with BIS directly`, fileId: file.id };
        markSim();
      } else if (kind === "report") {
        const r: any = await read("report", file);
        if (simulate) { r.customerName = (await customerOf(sql, row.customer_id)).name; r.date = new Date().toISOString().slice(0, 10); r.sampleWeightG = Number(BigInt(a.weight.grossMg)) / 1000; r.fineG = Math.round(r.sampleWeightG * r.purityPct * 10) / 1000; if (b.simulatedSample) r.sampleType = text(b.simulatedSample, 20); }
        const pct = Number(r?.purityPct);
        if (!(pct >= 37.5 && pct <= 99.99)) throw new HttpError(422, "purity not readable on the report; scan it again");
        const melted = MELTED_SAMPLE.test(String(r.sampleType ?? ""));
        if (melted && !meltApproved(data, a.id)) {
          await removeFile(sql, owner(id), file.id, "report for a melted sample without consent to melt");
          throw new HttpError(409, `${L}: this report is for a melted sample (${r.sampleType}). Melting needs the customer's consent to melt (melt OTP) first.`);
        }
        const method = simulate ? "simulated" : b.method === "machine" ? "machine" : "lab";
        const cu = await customerOf(sql, row.customer_id);
        addTest(data, a, {
          sentOut: b.method === "machine" ? false : !!a.sentOut, sentBy: a.sentBy ?? null,
          method, measuredBy: b.method === "machine" ? "machine" : "lab", purityBp: parseDec(pct.toFixed(2), 2, "purity").toString(),
          lab: r.lab ?? null, address: r.address ?? null, reportNo: r.reportNo ?? null, date: r.date ?? null, time: r.time ?? null, customerName: r.customerName ?? null,
          sampleType: r.sampleType ?? null, sampleWeightG: r.sampleWeightG ?? null, karat: r.karat ?? null, fineG: r.fineG ?? null, elements: Array.isArray(r.elements) ? r.elements.slice(0, 30) : null,
          melted, checks: reportChecks(r, cu, data, a), source: src, at: new Date().toISOString(), fileId: file.id,
        });
        markSim();
      } else if (kind === "after") {
        const r: any = await read("weight", file);
        if (!(Number(r?.grams) > 0)) throw new HttpError(422, "weight not readable; photograph the scale display with the returned piece");
        const d = abs(parseMg(Number(r.grams).toFixed(3), "grams") - BigInt(a.weight.grossMg));
        const t = [...(a.tests ?? [])].reverse().find((x: any) => x.sentOut);
        if (!t) throw new HttpError(409, "no lab test that was sent out for this piece");
        t.afterCheck = { grams: Number(r.grams).toFixed(3), diffMg: fmtMg(d), ok: d <= SAME_PIECE_TOL_MG, source: src, fileId: file.id };
        if (a.test?.id === t.id) a.test = t;
        markSim();
      } else if (kind === "voice") {
        // the shop check's verdict: purity is taken only from what the jeweller says, never typed
        const r: any = file.mime.startsWith("audio/") ? await read("voice", file) : null;
        const pct = Number(r?.purityPct), k = Number(r?.karat);
        const bpv = pct >= 37.5 && pct <= 99.99 ? parseDec(pct.toFixed(2), 2, "purity").toString() : KARAT_BP[Math.round(k)] ?? null;
        if (!bpv) throw new HttpError(422, `no purity heard in the voice note${r?.transcript ? ` ("${String(r.transcript).slice(0, 120)}")` : ""}; record again and say it clearly, for example "22 carat, 91.6 percent"`);
        const tq = String(r.technique ?? "").toLowerCase();
        a.voiceVerdict = { fileId: file.id, purityBp: bpv, karat: Number.isFinite(k) && k > 0 ? k : null, technique: tq.includes("acid") ? "acid" : tq.includes("melt") ? "melt" : tq ? "touchstone" : null, transcript: String(r.transcript ?? "").slice(0, 500), source: srcVoice };
        markSim();
      } else if (kind === "release_weight") {
        const r: any = await read("weight", file);
        const d = abs(parseMg(Number(r?.grams ?? 0).toFixed(3), "grams") - BigInt(a.weight.grossMg));
        a.releaseCheck = { grams: Number(r.grams).toFixed(3), diffMg: fmtMg(d), ok: d <= SAME_PIECE_TOL_MG, source: src, fileId: file.id };
        markSim();
      }
    } catch (e) { await removeFile(sql, owner(id), file.id, "could not be read").catch(() => {}); throw e; }
  }
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", `evidence:${kind}`, `${L}${simulate ? ", SIMULATED reading" : ""}`);
  return c.json(await dealView(sql, c.env, shop, id));
});

// Remove a wrong upload. Allowed until the final consent (melting and release photos: until the deal is closed).
deals.post("/:id/files/:fileId/remove", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id);
  if (["closed", "released", "stopped"].includes(row.status)) throw new HttpError(409, "this deal is closed");
  const [f] = await sql`select kind, meta from files where id = ${c.req.param("fileId")} and owner_type = 'deal' and owner_id = ${id} and deleted_at is null`;
  if (!f) throw new HttpError(404, "upload not found");
  if (data.otp2At && !["melt", "release_weight", "release_photo"].includes(f.kind)) throw new HttpError(409, "after the final consent the record is signed: uploads cannot be removed");
  if (!data.otp2At) assertUnlocked(data, stepOf(f.kind));
  const b = await c.req.json().catch(() => ({}));
  await removeFile(sql, owner(id), c.req.param("fileId"), text(b.reason, 120) || "removed by jeweller");
  // undo whatever was read from that upload
  const fid = c.req.param("fileId");
  for (const a of data.articles ?? []) {
    if (a.bill?.fileId === fid) delete a.bill;
    if (a.huid?.fileId === fid) delete a.huid;
    if (a.weight?.fileId === fid) { delete a.weight.grossMg; delete a.weight.weightSource; delete a.weight.fileId; }
    if (a.weight?.lessFileId === fid) { delete a.weight.lessMg; delete a.weight.lessSource; delete a.weight.lessFileId; }
    if (a.weight && !a.weight.grossMg && !a.weight.lessMg) delete a.weight;
    for (const v of ["lw", "height"]) if (a.size?.files?.[v] === fid) {
      delete a.size.files[v];
      for (const k of v === "lw" ? ["length", "width"] : ["height"]) delete a.size.mm[k];
      if (!Object.keys(a.size.mm).length) delete a.size;
    }
    dropTest(a, (t: any) => t.fileId === fid);
    if (a.voiceVerdict?.fileId === fid) delete a.voiceVerdict;
    for (const t of a.tests ?? []) if (t.afterCheck?.fileId === fid) delete t.afterCheck;
    if (a.releaseCheck?.fileId === fid) delete a.releaseCheck;
  }
  await save(sql, id, data);
  const a = data.articles?.find((x: any) => x.id === f.meta?.articleId);
  await logEvent(sql, shop.id, owner(id), "jeweller", "upload-removed", `${f.kind}${a ? ` of ${articleLabel(data, a)}` : ""}: ${text(b.reason, 120) || "removed by jeweller"}`);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/self-test", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  if (!data.otp1At) throw new HttpError(409, "the purity test starts only after the consent to test");
  const b = await c.req.json().catch(() => ({}));
  const a = articleOf(data, b.articleId), L = articleLabel(data, a);
  if (!a.weight?.grossMg) throw new HttpError(409, `${L}: weigh it on the scale photo before the purity test`);
  const files = await filesOf(sql, c.env, "deal", id);
  const n = countsOf(files, a.id);
  const v = a.voiceVerdict;
  if (!n.voice || !v) throw new HttpError(400, "record your voice verdict first: say the purity you found, for example \"22 carat, 91.6 percent\"");
  const technique = ["touchstone", "acid", "melt"].includes(b.technique) ? b.technique : v.technique ?? "touchstone";
  if (technique === "melt" && (row.mode === "pledge" || !meltApproved(data, a.id))) throw new HttpError(409, row.mode === "pledge" ? "pledged gold is never melted" : `${L}: melting needs the customer's consent to melt (melt OTP) first`);
  assertUnlocked(data, "test");
  const sim = String(v.source).startsWith("SIMULATED");
  addTest(data, a, { method: sim ? "simulated" : "self", measuredBy: "self", technique, purityBp: v.purityBp, voiceFileId: v.fileId, fileId: v.fileId, transcript: v.transcript,
    source: sim ? "SIMULATED voice verdict" : "jeweller's spoken verdict (voice note saved)", note: EVIDENCE.self.note, at: new Date().toISOString() });
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", "self-test", `${L}: ${fmtBp(BigInt(v.purityBp))}% by ${technique}, from the voice verdict`);
  return c.json(await dealView(sql, c.env, shop, id));
});

// Hallmark record: the purity on the piece's BIS CARE result (HUID) is used for the bill, labelled as hallmark.
deals.post("/:id/hallmark-test", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  if (!data.otp1At) throw new HttpError(409, "the purity test starts only after the consent to test");
  const b = await c.req.json().catch(() => ({}));
  const a = articleOf(data, b.articleId), L = articleLabel(data, a);
  if (!a.weight?.grossMg) throw new HttpError(409, `${L}: weigh it on the scale photo before the purity test`);
  if (!a.huid) throw new HttpError(400, `${L}: add the BIS CARE screenshot of its HUID first`);
  const bpv = hallmarkBp(a.huid.purity);
  if (!bpv) throw new HttpError(422, `${L}: the purity on the BIS CARE result could not be read (${a.huid.purity ?? "blank"}); upload the screenshot again`);
  assertUnlocked(data, "test");
  if ((a.tests ?? []).some((t: any) => t.measuredBy === "hallmark" && t.fileId === a.huid.fileId)) throw new HttpError(409, `${L}: the hallmark record is already added`);
  const sim = String(a.huid.source).startsWith("SIMULATED");
  const gw = Number(a.huid.grossWeightG), now = Number(BigInt(a.weight.grossMg)) / 1000;
  const checks = gw > 0 ? [{ ok: Math.abs(gw - now) <= 0.05, text: Math.abs(gw - now) <= 0.05 ? `Weight matches the hallmark record (${gw} g)` : `Weight differs from the hallmark record: BIS says ${gw} g, the scale ${now.toFixed(3)} g` }] : [];
  addTest(data, a, { method: sim ? "simulated" : "hallmark", measuredBy: "hallmark", purityBp: bpv, huid: a.huid.huid, hallmarkPurity: a.huid.purity, hallmarkDate: a.huid.hallmarkDate, ahc: a.huid.ahc,
    checks, fileId: a.huid.fileId, source: sim ? "SIMULATED BIS CARE reading" : a.huid.source, note: EVIDENCE.hallmark.note, at: new Date().toISOString() });
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", "hallmark-test", `${L}: ${fmtBp(BigInt(bpv))}% from HUID ${a.huid.huid}${sim ? " (SIMULATED)" : ""}`);
  return c.json(await dealView(sql, c.env, shop, id));
});

// The jeweller chooses which test result is used for the bill (all tests stay on the report).
deals.post("/:id/choose-test", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  assertUnlocked(data, "test");
  const b = await c.req.json().catch(() => ({}));
  const a = articleOf(data, b.articleId);
  const t = (a.tests ?? []).find((x: any) => x.id === String(b.testId ?? ""));
  if (!t) throw new HttpError(404, "test not found");
  a.test = t;
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", "test-chosen", `${articleLabel(data, a)}: ${fmtBp(BigInt(t.purityBp))}% (${t.method}) used for the bill`);
  return c.json(await dealView(sql, c.env, shop, id));
});

// "Next" on a page locks that step. Changing it later needs the customer's OTP (purpose "unlock").
deals.post("/:id/lock", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  const b = await c.req.json().catch(() => ({}));
  const step = String(b.step ?? "");
  if (!(STEPS as readonly string[]).includes(step)) throw new HttpError(400, "unknown step");
  if (!(data.locked ?? []).includes(step)) {
    data.locked = [...(data.locked ?? []), step];
    await save(sql, id, data);
    await logEvent(sql, shop.id, owner(id), "jeweller", "step-locked", step);
  }
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/sent-out", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  const b = await c.req.json().catch(() => ({}));
  const a = articleOf(data, b.articleId);
  assertUnlocked(data, "test");
  a.sentOut = !!b.sentOut; a.sentBy = b.sentBy === "customer" ? "customer" : "shop";
  await save(sql, id, data);
  await logEvent(sql, shop.id, owner(id), "jeweller", a.sentOut ? "sent-out-for-test" : "test-in-shop", `${articleLabel(data, a)}${a.sentOut ? `, taken by ${a.sentBy}` : ""}`);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/new-item", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  assertUnlocked(data, "deal");
  if (row.mode !== "exchange") throw new HttpError(400, "only for an exchange");
  const b = await c.req.json().catch(() => ({}));
  const grade = String(b.purityBp ?? "");
  if (!(grade in data.rates.table)) throw new HttpError(400, "choose the new item's karat", "purity");
  const huid = normHuid(b.huid);
  if (huid && !HUID_RE.test(huid)) throw new HttpError(400, "HUID is 6 letters or numbers", "huid");
  data.newItem = { name: text(b.name, 60) || "New jewellery", netMg: parseMg(b.netG, "netG").toString(), purityBp: grade, makingBp: parseDec(b.makingPct, 2, "makingPct", { max: 5000n }).toString(), huid: huid || null };
  await save(sql, id, data);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/payment", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  assertUnlocked(data, "deal");
  const b = await c.req.json().catch(() => ({}));
  if (!["cash", "bank", "upi", "adjusted"].includes(b.mode)) throw new HttpError(400, "choose a payment mode");
  data.payment = b.mode; await save(sql, id, data);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/loan-amount", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  assertUnlocked(data, "deal");
  if (row.mode !== "pledge") throw new HttpError(400, "only for a gold loan");
  const b = await c.req.json().catch(() => ({}));
  const v = parseDec(b.amount, 2, "amount", { allowEmpty: true });
  data.requestedPaise = v > 0n ? v.toString() : null; await save(sql, id, data);
  return c.json(await dealView(sql, c.env, shop, id));
});

// ---------- consents by OTP: test, melt, final, release ----------
const OTP_WHAT: Record<string, string> = {
  otp1: "Consent to test: the details recorded so far. Testing starts only after you agree.",
  result: "You accept the purity test result.",
  melt: "Consent to melt. Melting cannot be undone.",
  otp2: "Final consent: test results and the calculation.",
  release: "Gold loan release: confirm you received your jewellery back.",
};
deals.post("/:id/otp", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row, data } = await load(sql, shop.id, id); assertOpen(row);
  if (data.blocked) throw new HttpError(409, data.blocked);
  const b = await c.req.json().catch(() => ({}));
  const purpose = String(b.purpose ?? "");
  const cu = await customerOf(sql, row.customer_id);
  const files = await filesOf(sql, c.env, "deal", id);
  const ck = checklist(row, data, cu, files);
  let result = row.result, what = OTP_WHAT[purpose];
  const STEP_NAME: Record<string, string> = { pieces: "the list of jewellery", bill: "old bill and HUID", weight: "weight", photos: "photos", mat: "size on the mat", test: "purity test", deal: "new jewellery, loan amount and payment" };
  if (purpose === "otp1") { if (!ck.otp1Ready) throw new HttpError(409, "complete the checklist before the consent to test"); if (data.otp1At) throw new HttpError(409, "consent to test already given"); }
  else if (purpose === "result") {
    if (!ck.resultReady) throw new HttpError(409, "finish the purity check of every piece first");
    if (data.resultAt) throw new HttpError(409, "the customer already accepted the result");
  } else if (purpose === "unlock") {
    if (data.otp2At) throw new HttpError(409, "after the final consent the record is signed and cannot be changed");
    const step = String(b.step ?? "");
    if (!(data.locked ?? []).includes(step) && !(step === "test" && data.resultAt)) throw new HttpError(400, "this step is not locked");
    data.pendingUnlock = step;
    what = `Allow the shop to change: ${STEP_NAME[step] ?? step}. Every change is recorded.`;
    await save(sql, id, data);
  }
  else if (purpose === "melt") {
    if (row.mode === "pledge") throw new HttpError(409, "pledged gold is never melted");
    if (!data.otp1At) throw new HttpError(409, "consent to test comes first");
    if (data.otp2At) throw new HttpError(409, "after the final consent the gold belongs to the shop: no melt consent is needed");
    const ids: string[] = Array.isArray(b.articleIds) ? b.articleIds.map(String) : [];
    const arts = ids.map(x => articleOf(data, x)).filter(a => !meltApproved(data, a.id));
    if (!arts.length) throw new HttpError(400, "choose the jewellery to be melted");
    data.pendingMelt = arts.map(a => a.id);
    what = `Consent to melt: ${arts.map(a => articleLabel(data, a)).join(", ")}. Melting cannot be undone.`;
    await save(sql, id, data);
  } else if (purpose === "otp2") {
    if (!ck.otp2Ready) throw new HttpError(409, "complete the checklist before the final consent");
    result = compute(row, data, shop);
    await sql`update deals set result = ${sql.json(result)} where id = ${id}`;
  } else if (purpose === "release") {
    if (row.status !== "pledged") throw new HttpError(409, "only a pledged loan can be released");
    for (const a of data.articles) if (!a.releaseCheck?.ok) throw new HttpError(409, `${articleLabel(data, a)}: weigh it at release first; it must match the pledge`);
    if (!files.some(f => f.kind === "release_photo")) throw new HttpError(409, "take a photo of the jewellery at release");
    const [loan] = await sql`select * from loans where deal_id = ${id}`;
    const { outstandingOf } = await import("./loans");
    const o = await outstandingOf(sql, loan);
    if (o.total > 0n) throw new HttpError(409, `₹${fmtPaise(o.total)} is still due; record the payment first`);
  } else throw new HttpError(400, "unknown OTP");
  const code = newCode();
  const status = purpose === "otp1" || purpose === "otp2" ? purpose : row.status;
  await sql`update deals set otp_hash = ${await sha256(`${id}|${code}`)}, otp_purpose = ${purpose}, otp_expires_at = ${new Date(Date.now() + OTP_MINUTES * 60_000)}, status = ${status} where id = ${id}`;
  const sent = await sendOtp(c.env, row.otp_channel, cu.phone, code);
  await logEvent(sql, shop.id, owner(id), "system", `otp-sent:${purpose}`, `${row.otp_channel}${sent.sent ? "" : " (demo OTP shown on screen)"}`);
  const origin = new URL(c.req.url).origin;
  const msg = `${shop.name}: your Kasauti OTP is ${code} (valid ${OTP_MINUTES} minutes). ${what} Share it only if you agree.`;
  const out: any = { purpose, channel: row.otp_channel, sent: sent.sent, how: sent.how, result };
  if (!sent.sent) {
    out.demoOtp = code;
    out.manualLink = row.otp_channel === "sms" ? `sms:+91${cu.phone}?body=${encodeURIComponent(msg)}` : `https://wa.me/91${cu.phone}?text=${encodeURIComponent(msg)}`;
  }
  if (row.copilot_phone && (purpose === "otp1" || purpose === "otp2")) {
    const step = purpose === "otp1" ? "Message 1 of 2 (consent to test)" : "Message 2 of 2 (final consent)";
    const body = `${shop.name}: ${step} for ${cu.name}'s ${sectionName(row.mode)}.\n${summary(data, result)}\nSee every photo and reading, pause the deal, or approve it: ${origin}/d/${id}?k=${row.copilot_key}`;
    out.copilotLink = `https://wa.me/91${row.copilot_phone}?text=${encodeURIComponent(body)}`;
    data[purpose === "otp1" ? "copilotMsg1At" : "copilotMsg2At"] = new Date().toISOString();
    await save(sql, id, data);
  }
  return c.json(out);
});

const fineOf = (net: bigint, purity: number) => ((net * BigInt(purity)) / 10000n).toString();

export async function approve(sql: Sql, env: Env, row: any, purpose: string, actor: "customer" | "copilot") {
  await sql.begin(async (tx: any) => {
    const [fresh] = await tx`select * from deals where id = ${row.id} for update`;
    const data = fresh.data;
    const done = (status: string) => tx`update deals set data = ${tx.json(data)}, status = ${status}, otp_hash = null, otp_purpose = null, updated_at = now() where id = ${row.id}`;
    if (purpose === "otp1") {
      data.otp1At = new Date().toISOString(); data.otp1By = actor;
      await done("testing");
    } else if (purpose === "result") {
      data.resultAt = new Date().toISOString(); data.resultBy = actor;
      data.locked = [...new Set([...(data.locked ?? []), "test"])];
      await done(fresh.status);
    } else if (purpose === "unlock") {
      const step = data.pendingUnlock;
      data.locked = (data.locked ?? []).filter((x: string) => x !== step);
      if (step === "test") { delete data.resultAt; delete data.resultBy; }
      data.unlocks = [...(data.unlocks ?? []), { step, at: new Date().toISOString(), by: actor }];
      delete data.pendingUnlock;
      await done(fresh.status);
    } else if (purpose === "melt") {
      data.meltConsents = [...(data.meltConsents ?? []), { at: new Date().toISOString(), by: actor, articleIds: data.pendingMelt ?? [] }];
      delete data.pendingMelt;
      await done(fresh.status);
    } else if (purpose === "otp2") {
      data.otp2At = new Date().toISOString(); data.otp2By = actor;
      const sig = await hmac(secretOf(env), signingString(fresh, data, fresh.result));
      const status = fresh.mode === "pledge" ? "pledged" : "approved";
      await tx`update deals set data = ${tx.json(data)}, signed = ${tx.json(data)}, signature = ${sig}, status = ${status}, otp_hash = null, otp_purpose = null, updated_at = now() where id = ${row.id}`;
      const bucket = fresh.mode === "pledge" ? "pledged" : "old_unmelted";
      for (const a of data.articles) {
        const net = BigInt(a.weight.grossMg) - BigInt(a.weight.lessMg ?? 0), purity = Number(a.test.purityBp);
        const evidence = a.test.method === "simulated" ? "simulated" : a.test.method;
        const desc = `${fresh.mode === "pledge" ? "Pledged" : "Old"} ${a.kind}`;
        // a piece this shop has seen before (same HUID) is updated, not duplicated
        let [item] = a.huid?.huid ? await tx`update items set bucket = ${bucket}, gross_mg = ${a.weight.grossMg}, net_mg = ${net.toString()}, purity_bp = ${purity},
            purity_evidence = ${evidence}, deal_id = ${row.id}, updated_at = now() where shop_id = ${fresh.shop_id} and huid = ${a.huid.huid} returning id` : [];
        if (!item) [item] = await tx`insert into items (shop_id, description, kind, huid, bis, purity_bp, purity_evidence, gross_mg, net_mg, bucket, source, deal_id)
          values (${fresh.shop_id}, ${desc}, ${a.kind}, ${a.huid?.huid ?? null}, ${a.huid ? tx.json(a.huid) : null},
            ${purity}, ${evidence}, ${a.weight.grossMg}, ${net.toString()}, ${bucket}, 'deal', ${row.id}) returning id`;
        await tx`insert into stock_moves (shop_id, item_id, to_bucket, weight_mg, purity_bp, fine_mg, reason, ref_type, ref_id)
          values (${fresh.shop_id}, ${item.id}, ${bucket}, ${net.toString()}, ${purity}, ${fineOf(net, purity)}, ${fresh.mode === "pledge" ? "gold loan pledge" : "old gold bought"}, 'deal', ${row.id})`;
      }
      if (fresh.mode === "exchange" && data.newItem?.huid) {
        const [sold] = await tx`update items set bucket = 'sold', updated_at = now() where shop_id = ${fresh.shop_id} and huid = ${data.newItem.huid} and bucket = 'ready' returning id, net_mg, purity_bp`;
        if (sold) await tx`insert into stock_moves (shop_id, item_id, from_bucket, to_bucket, weight_mg, purity_bp, fine_mg, reason, ref_type, ref_id)
          values (${fresh.shop_id}, ${sold.id}, 'ready', 'sold', ${sold.net_mg}, ${sold.purity_bp}, ${fineOf(BigInt(sold.net_mg), sold.purity_bp ?? 0)}, 'sold in exchange', 'deal', ${row.id})`;
      }
      if (fresh.mode === "pledge") {
        const r = fresh.result.loan;
        await tx`insert into loans (deal_id, shop_id, principal_paise, ltv_bp, interest_bp_month, term_months, due_at)
          values (${row.id}, ${fresh.shop_id}, ${r.principalPaise}, ${Math.round(Number(r.ltvPct) * 100)}, ${Math.round(Number(r.interestPctMonth) * 100)}, ${r.months}, ${r.dueDate})`;
      }
    } else if (purpose === "release") {
      data.releasedAt = new Date().toISOString();
      await done("released");
      await tx`update loans set status = 'released', released_at = now() where deal_id = ${row.id}`;
      const its = await tx`update items set bucket = 'returned', updated_at = now() where deal_id = ${row.id} and bucket = 'pledged' returning id, net_mg, purity_bp`;
      for (const it of its) await tx`insert into stock_moves (shop_id, item_id, from_bucket, to_bucket, weight_mg, purity_bp, fine_mg, reason, ref_type, ref_id)
        values (${row.shop_id}, ${it.id}, 'pledged', 'returned', ${it.net_mg}, ${it.purity_bp}, ${fineOf(BigInt(it.net_mg), it.purity_bp ?? 0)}, 'loan released to owner', 'deal', ${row.id})`;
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
  const { row } = await load(sql, shop.id, id);
  if (row.status !== "approved") throw new HttpError(409, "only an approved sale or exchange can be closed");
  const [{ n }] = await sql`select count(*)::int n from files where owner_type = 'deal' and owner_id = ${id} and kind = 'melt' and deleted_at is null`;
  await sql`update deals set status = 'closed', updated_at = now() where id = ${id}`;
  await logEvent(sql, shop.id, owner(id), "jeweller", "closed", n ? `${n} melting photo(s) attached` : null);
  return c.json(await dealView(sql, c.env, shop, id));
});

deals.post("/:id/stop", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const { row } = await load(sql, shop.id, id);
  if (["closed", "released", "stopped", "approved", "pledged"].includes(row.status)) throw new HttpError(409, "an approved deal cannot be stopped");
  const b = await c.req.json().catch(() => ({}));
  const reason = text(b.reason, 200) || "stopped";
  await sql`update deals set status = 'stopped', paused = false, updated_at = now() where id = ${id}`;
  await logEvent(sql, shop.id, owner(id), "jeweller", "stopped", `${reason}. Jewellery returned to the customer.`);
  return c.json(await dealView(sql, c.env, shop, id));
});

// ---------- Kasauti A4 mat (4 signed corner QRs) ----------
export const scales = new Hono<AppEnv>();
scales.post("/", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const id = randomId(10), exp = new Date(Date.now() + SCALE_DAYS * 86_400_000);
  await sql`insert into scales (id, shop_id, qr_mm, expires_at, layout) values (${id}, ${shop.id}, 22, ${exp}, 'a4mat')`;
  const qrs: Record<string, string> = {};
  for (const k of [1, 2, 3, 4]) qrs[k] = `KSC2.${id}.${k}.${(await hmac(secretOf(c.env), `kasauti-mat|${id}|${shop.id}|${exp.toISOString()}|${k}`)).slice(0, 16)}`;
  return c.json({ id, qrs, qrMm: 22, expiresAt: exp.toISOString(), shopName: shop.name }, 201);
});
scales.get("/", async c => c.json(await c.get("sql")`select id, layout, created_at, expires_at, revoked, print_confirmed_at from scales where shop_id = ${c.get("shop").id} order by created_at desc limit 50`));
/** Signed QR texts of a mat again (to print another copy of the same mat). */
scales.get("/:id", async c => {
  const shop = c.get("shop");
  const [sc] = await c.get("sql")`select * from scales where id = ${c.req.param("id")} and shop_id = ${shop.id} and layout = 'a4mat'`;
  if (!sc) throw new HttpError(404, "mat not found");
  const qrs: Record<string, string> = {};
  for (const k of [1, 2, 3, 4]) qrs[k] = `KSC2.${sc.id}.${k}.${(await hmac(secretOf(c.env), `kasauti-mat|${sc.id}|${shop.id}|${new Date(sc.expires_at).toISOString()}|${k}`)).slice(0, 16)}`;
  return c.json({ id: sc.id, qrs, qrMm: 22, expiresAt: sc.expires_at, shopName: shop.name, printConfirmedAt: sc.print_confirmed_at });
});
/** The jeweller measured the printed 10 cm test line with a ruler: it is exactly 10 cm. */
scales.post("/:id/confirm-print", async c => {
  const b = await c.req.json().catch(() => ({}));
  if (b.tenCm !== true) throw new HttpError(400, "measure the 10 cm test line with a ruler; if it is not exactly 10 cm, print again at 100% (actual size)");
  const [r] = await c.get("sql")`update scales set print_confirmed_at = now() where id = ${c.req.param("id")} and shop_id = ${c.get("shop").id} returning id`;
  if (!r) throw new HttpError(404, "mat not found");
  return c.json({ ok: true });
});
scales.post("/:id/withdraw", async c => {
  await c.get("sql")`update scales set revoked = true where id = ${c.req.param("id")} and shop_id = ${c.get("shop").id}`;
  return c.json({ ok: true });
});

export { load as loadDeal };
