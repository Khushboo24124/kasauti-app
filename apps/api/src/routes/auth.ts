// Shop sign-up, login and the demo shop. Sessions are signed tokens; PINs are PBKDF2-hashed.
import { Hono } from "hono";
import { tableFrom24 } from "../domain/gold";
import type { AppEnv } from "../env";
import { secretOf } from "../env";
import { HttpError, PHONE_RE, cleanPhone, text } from "../lib/http";
import { hashPin, checkPin, makeToken } from "../lib/crypto";

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const DEMO_PHONE = "9000000000";

export const auth = new Hono<AppEnv>();

auth.post("/register", async c => {
  const b = await c.req.json().catch(() => ({}));
  const phone = cleanPhone(b.phone);
  if (!PHONE_RE.test(phone)) throw new HttpError(400, "mobile must be 10 digits", "phone");
  if (!/^\d{4,6}$/.test(String(b.pin ?? ""))) throw new HttpError(400, "PIN must be 4 to 6 digits", "pin");
  const name = text(b.name, 80), owner = text(b.ownerName, 60), city = text(b.city, 60);
  if (!name) throw new HttpError(400, "shop name is required", "name");
  if (!owner) throw new HttpError(400, "owner name is required", "ownerName");
  if (!city) throw new HttpError(400, "town or city is required", "city");
  const gstin = text(b.gstin, 15).toUpperCase();
  if (gstin && !GSTIN_RE.test(gstin)) throw new HttpError(400, "GSTIN format looks wrong", "gstin");
  const sql = c.get("sql");
  const [exists] = await sql`select 1 from shops where phone = ${phone}`;
  if (exists) throw new HttpError(409, "a shop with this mobile already exists: log in", "phone");
  const [shop] = await sql`
    insert into shops (name, owner_name, phone, city, gstin, bis_reg, pin_hash)
    values (${name}, ${owner}, ${phone}, ${city}, ${gstin || null}, ${text(b.bisReg, 40) || null}, ${await hashPin(String(b.pin))})
    returning id`;
  return c.json({ token: await makeToken(secretOf(c.env), shop.id) }, 201);
});

auth.post("/login", async c => {
  const b = await c.req.json().catch(() => ({}));
  const [shop] = await c.get("sql")`select id, pin_hash from shops where phone = ${cleanPhone(b.phone)} and not is_demo`;
  if (!shop || !(await checkPin(String(b.pin ?? ""), shop.pin_hash))) throw new HttpError(401, "mobile or PIN is wrong");
  return c.json({ token: await makeToken(secretOf(c.env), shop.id) });
});

// Demo shop: created on first use, clearly marked as demo everywhere. Session lasts one day.
auth.post("/demo", async c => {
  const sql = c.get("sql");
  let [shop] = await sql`select id from shops where phone = ${DEMO_PHONE}`;
  if (!shop) {
    [shop] = await sql`
      insert into shops (name, owner_name, phone, city, gstin, pin_hash, is_demo, sell_rate24_paise, buy_rate24_paise, rate_set_at, karat_rates)
      values ('Sri Lakshmi Jewellers (Demo)', 'Demo Owner', ${DEMO_PHONE}, 'Ranchi', null, ${await hashPin("1234")}, true, 1300000, 1220000, now(), ${sql.json(tableFrom24(1220000n, 1300000n))})
      returning id`;
  }
  return c.json({ token: await makeToken(secretOf(c.env), shop.id, 1) });
});
