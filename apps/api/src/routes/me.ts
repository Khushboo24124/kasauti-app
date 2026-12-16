// Customer app. The customer signs in with name, mobile and address, verified by OTP.
// Records are matched by the verified mobile number only, so a customer sees only their own records,
// from every shop that uses Kasauti. Everything here is read-only for the customer: the only things a
// customer can send are "something looks wrong" messages to the shop and questions to the assistant.
import { Hono } from "hono";
import type { AppEnv, Account } from "../env";
import { secretOf } from "../env";
import { HttpError, PHONE_RE, cleanPhone, text } from "../lib/http";
import { makeToken, readToken, safeEqual } from "../lib/crypto";
import { logEvent } from "../lib/evidence";
import { OTP_MINUTES, newCode, sendOtp, sha256 } from "../services/otp";
import { askAssistant } from "../services/assistant";
import { loadDeal, articleLabel } from "./deals";
import { publicDealView } from "./public";

const OTPS_PER_HOUR = 5, OTP_TRIES = 5, AI_PER_DAY = 40, CONCERNS_PER_DAY = 10;
const CLOSED = ["closed", "released", "stopped"];

// ---------- sign in ----------
export const custAuth = new Hono<AppEnv>();

custAuth.post("/otp", async c => {
  const b = await c.req.json().catch(() => ({}));
  const name = text(b.name, 60), address = text(b.address, 200), phone = cleanPhone(b.phone);
  if (!name) throw new HttpError(400, "please write your name", "name");
  if (!PHONE_RE.test(phone)) throw new HttpError(400, "mobile number must be 10 digits", "phone");
  if (!address) throw new HttpError(400, "please write your address", "address");
  const sql = c.get("sql");
  const [old] = await sql`select sent_count, window_start from customer_login_otps where phone = ${phone}`;
  const fresh = !old || Date.now() - new Date(old.window_start).getTime() > 3600_000;
  if (!fresh && old.sent_count >= OTPS_PER_HOUR) throw new HttpError(429, "too many OTPs for this number; try again after an hour");
  const code = newCode(), hash = await sha256(`cust|${phone}|${code}`);
  await sql`insert into customer_login_otps (phone, pending_name, pending_address, otp_hash, expires_at, tries, sent_count, window_start)
    values (${phone}, ${name}, ${address}, ${hash}, now() + ${`${OTP_MINUTES} minutes`}::interval, 0, 1, now())
    on conflict (phone) do update set pending_name = excluded.pending_name, pending_address = excluded.pending_address, otp_hash = excluded.otp_hash,
      expires_at = excluded.expires_at, tries = 0,
      sent_count = ${fresh ? 1 : sql`customer_login_otps.sent_count + 1`}, window_start = ${fresh ? sql`now()` : sql`customer_login_otps.window_start`}`;
  const s = await sendOtp(c.env, "whatsapp", phone, code);
  // until WhatsApp sending is connected, the OTP is shown on screen and clearly labelled as a demo OTP
  return c.json({ sent: s.sent, how: s.how, demoOtp: s.sent ? undefined : code, minutes: OTP_MINUTES });
});

custAuth.post("/verify", async c => {
  const b = await c.req.json().catch(() => ({}));
  const phone = cleanPhone(b.phone), otp = String(b.otp ?? "").trim();
  const sql = c.get("sql");
  const [o] = await sql`select * from customer_login_otps where phone = ${phone}`;
  if (!o || new Date(o.expires_at) < new Date()) throw new HttpError(400, "OTP expired; ask for a new one", "otp");
  if (o.tries >= OTP_TRIES) throw new HttpError(429, "too many wrong tries; ask for a new OTP", "otp");
  if (!/^\d{6}$/.test(otp) || !safeEqual(await sha256(`cust|${phone}|${otp}`), o.otp_hash)) {
    await sql`update customer_login_otps set tries = tries + 1 where phone = ${phone}`;
    throw new HttpError(400, "wrong OTP", "otp");
  }
  const [acc] = await sql`insert into customer_accounts (phone, name, address) values (${phone}, ${o.pending_name}, ${o.pending_address})
    on conflict (phone) do update set name = excluded.name, address = excluded.address, verified_at = now() returning id`;
  await sql`delete from customer_login_otps where phone = ${phone}`;
  return c.json({ token: await makeToken(secretOf(c.env), `c-${acc.id}`, 30) });
});

// ---------- signed-in customer ----------
export const me = new Hono<AppEnv>();

me.use("*", async (c, next) => {
  const token = (c.req.header("authorization") ?? "").replace(/^Bearer\s+/i, "") || null;
  const id = await readToken(secretOf(c.env), token);
  if (!id || !id.startsWith("c-")) throw new HttpError(401, "please sign in again");
  const [acc] = await c.get("sql")`select * from customer_accounts where id = ${id.slice(2)}`;
  if (!acc) throw new HttpError(401, "please sign in again");
  c.set("account", acc as Account);
  await next();
});

const masked = (p: string) => `xxxxxx${p.slice(-4)}`;

me.get("/", c => { const a = c.get("account"); return c.json({ name: a.name, phone: masked(a.phone), address: a.address }); });

/** Every record of this mobile number, newest change first. */
async function records(sql: any, acc: Account, shopId: string | null = null) {
  const rows = await sql`
    select d.id, d.mode, d.status, d.paused, d.created_at, d.otp_purpose, d.result, d.data, s.id as shop_id, s.name as shop_name, s.city as shop_city, s.is_demo,
      greatest(d.updated_at, (select max(e.at) from events e where e.owner_type = 'deal' and e.owner_id = d.id),
        (select max(f.created_at) from files f where f.owner_type = 'deal' and f.owner_id = d.id)) as changed_at,
      rs.seen_at,
      (select count(*)::int from concerns k where k.deal_id = d.id and k.account_id = ${acc.id} and k.reply is not null and k.replied_at > coalesce(rs.seen_at, 'epoch'::timestamptz)) as new_replies
    from deals d join customers cu on cu.id = d.customer_id join shops s on s.id = d.shop_id
    left join record_seen rs on rs.deal_id = d.id and rs.account_id = ${acc.id}
    where cu.phone = ${acc.phone} ${shopId ? sql`and d.shop_id = ${shopId}` : sql``}
    order by changed_at desc nulls last limit 200`;
  return rows.map((r: any) => ({
    id: r.id, mode: r.mode, status: r.status, paused: r.paused, createdAt: r.created_at, changedAt: r.changed_at,
    shop: { name: r.shop_name, city: r.shop_city, isDemo: r.is_demo },
    pieces: (r.data?.articles ?? []).map((a: any) => articleLabel(r.data, a)),
    amount: r.result?.balance?.amount ?? null, who: r.result?.balance?.who ?? null, simulated: !!r.data?.simulated?.length,
    waitingForYou: r.otp_purpose && !CLOSED.includes(r.status) ? r.otp_purpose : null,
    open: !CLOSED.includes(r.status),
    isNew: !r.seen_at || (r.changed_at && new Date(r.changed_at) > new Date(r.seen_at)) || r.new_replies > 0,
  }));
}

me.get("/records", async c => c.json(await records(c.get("sql"), c.get("account"))));

/** One record, only if it belongs to this mobile number. */
async function ownDeal(sql: any, acc: Account, id: string) {
  const { row, data } = await loadDeal(sql, null, String(id).toUpperCase()).catch(() => { throw new HttpError(404, "record not found"); });
  const [cu] = await sql`select phone from customers where id = ${row.customer_id}`;
  if (!cu || cu.phone !== acc.phone) throw new HttpError(404, "record not found");
  return { row, data };
}

me.get("/records/:id", async c => {
  const sql = c.get("sql"), acc = c.get("account");
  const { row, data } = await ownDeal(sql, acc, c.req.param("id"));
  const view = await publicDealView(sql, c.env, row, data, "owner", { voice: true });
  const [seen] = await sql`select seen_at from record_seen where account_id = ${acc.id} and deal_id = ${row.id}`;
  const concerns = await sql`select id, file_id, message, reply, replied_at, created_at from concerns where deal_id = ${row.id} and account_id = ${acc.id} order by created_at`;
  return c.json({ ...view, seenAt: seen?.seen_at ?? null, concerns: concerns.map((k: any) => ({ id: k.id, fileId: k.file_id, message: k.message, reply: k.reply, repliedAt: k.replied_at, at: k.created_at })) });
});

me.post("/records/:id/seen", async c => {
  const sql = c.get("sql"), acc = c.get("account");
  const { row } = await ownDeal(sql, acc, c.req.param("id"));
  await sql`insert into record_seen (account_id, deal_id) values (${acc.id}, ${row.id}) on conflict (account_id, deal_id) do update set seen_at = now()`;
  return c.json({ ok: true });
});

me.post("/records/:id/concern", async c => {
  const sql = c.get("sql"), acc = c.get("account");
  const b = await c.req.json().catch(() => ({}));
  const { row } = await ownDeal(sql, acc, c.req.param("id"));
  const message = text(b.message, 600);
  if (message.length < 5) throw new HttpError(400, "please write what looks wrong", "message");
  const [{ n }] = await sql`select count(*)::int as n from concerns where account_id = ${acc.id} and created_at > now() - interval '1 day'`;
  if (n >= CONCERNS_PER_DAY) throw new HttpError(429, "you have sent many messages today; please talk to the shop directly");
  let fileId: string | null = null, about = "";
  if (b.fileId) {
    const [f] = await sql`select id, kind from files where id = ${String(b.fileId)} and owner_type = 'deal' and owner_id = ${row.id}`.catch(() => []);
    if (!f) throw new HttpError(400, "that photo or document is not in this record");
    fileId = f.id; about = ` (about: ${f.kind})`;
  }
  await sql`insert into concerns (shop_id, deal_id, account_id, file_id, message) values (${row.shop_id}, ${row.id}, ${acc.id}, ${fileId}, ${message})`;
  await logEvent(sql, row.shop_id, { type: "deal", id: row.id }, "customer", "concern", `${message}${about}`);
  return c.json({ ok: true }, 201);
});

/** Shop QR scanned at the counter: that shop and this customer's records there, the open one first. */
me.get("/shop/:code", async c => {
  const sql = c.get("sql"), acc = c.get("account");
  const [shop] = await sql`select id, name, city, is_demo, gstin, bis_reg from shops where qr_code = ${String(c.req.param("code")).toUpperCase()}`;
  if (!shop) throw new HttpError(404, "this QR is not a Kasauti shop QR");
  const list = await records(sql, acc, shop.id);
  const current = list.find((r: any) => r.open) ?? null;
  return c.json({ shop: { name: shop.name, city: shop.city, isDemo: shop.is_demo, gstin: shop.gstin, bisReg: shop.bis_reg }, phone: masked(acc.phone), current, records: list });
});

/** The assistant (Gemini). It sees only this customer's own records. */
me.post("/assistant", async c => {
  const sql = c.get("sql"), acc = c.get("account");
  const b = await c.req.json().catch(() => ({}));
  const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-12)
    .map((m: any) => ({ role: m.role === "model" ? "model" as const : "user" as const, text: text(m.text, 1000) })).filter((m: any) => m.text);
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") throw new HttpError(400, "ask a question");
  const today = new Date().toISOString().slice(0, 10);
  const used = acc.ai_day && new Date(acc.ai_day).toISOString().slice(0, 10) === today ? acc.ai_count : 0;
  if (used >= AI_PER_DAY) throw new HttpError(429, "you have asked many questions today; please try again tomorrow");
  await sql`update customer_accounts set ai_day = ${today}, ai_count = ${used + 1} where id = ${acc.id}`;
  const list = await records(sql, acc);
  const looking = b.dealId ? String(b.dealId).toUpperCase() : null;
  const detail = await Promise.all(list.slice(0, 8).map(async (r: any) => {
    const { row, data } = await loadDeal(sql, null, r.id);
    return summarise(row, data, r, looking === r.id);
  }));
  const LANG: Record<string, string> = { en: "English", hi: "Hindi (Devanagari script)", kn: "Kannada (Kannada script)", bn: "Bengali (Bengali script)" };
  const audio = typeof b.audio === "string" && /^data:audio\/[\w.+-]+(;codecs=[\w.,-]+)?;base64,/.test(b.audio) && b.audio.length < 1_500_000 ? b.audio : undefined;
  const answer = await askAssistant(c.env, acc.name, detail, msgs, LANG[String(b.lang)] ?? "English", audio);
  return c.json({ answer });
});

/** A short, plain summary of one record for the assistant: no files, no other people's data. */
function summarise(row: any, data: any, r: any, looking: boolean) {
  const pct = (bp: any) => bp ? `${(Number(bp) / 100).toFixed(2)}%` : null;
  const g = (mg: any) => mg ? `${(Number(mg) / 1000).toFixed(3)} g` : null;
  return {
    record: row.id, customerIsLookingAtThis: looking || undefined, shop: `${r.shop.name}, ${r.shop.city}${r.shop.isDemo ? " (DEMO SHOP)" : ""}`,
    type: row.mode === "pledge" ? "gold loan" : row.mode === "sell" ? "sold old gold" : "exchanged old gold for new",
    status: row.status, started: new Date(row.created_at).toISOString().slice(0, 10),
    simulatedReadings: data.simulated?.length ? data.simulated : undefined,
    pieces: (data.articles ?? []).map((a: any) => ({
      piece: articleLabel(data, a), weight: g(a.weight?.grossMg), stonesOrDirt: g(a.weight?.lessMg),
      oldBillSays: a.bill?.karat ?? undefined, hallmark: a.huid ? `${a.huid.huid}, ${a.huid.purity}` : undefined,
      sizeMm: a.size?.mm ?? undefined,
      purityUsedForBill: a.test ? `${pct(a.test.purityBp)} by ${a.test.method === "simulated" ? `SIMULATED ${a.test.measuredBy} reading (demo, not real)` : a.test.method === "self" ? `shop's own check (${a.test.technique}), about ±2%, jeweller's spoken verdict saved` : a.test.method === "hallmark" ? `BIS hallmark record (HUID ${a.test.huid})` : a.test.measuredBy}` : undefined,
      jewellersVoiceVerdict: a.test?.transcript ?? undefined,
      otherChecks: (a.tests ?? []).filter((t: any) => t.id !== a.test?.id).map((t: any) => `${pct(t.purityBp)} by ${t.method === "simulated" ? "SIMULATED reading" : t.method}`),
    })),
    calculation: row.result ?? "not done yet",
    consents: { testing: !!data.otp1At, resultAccepted: !!data.resultAt, final: !!data.otp2At },
  };
}
