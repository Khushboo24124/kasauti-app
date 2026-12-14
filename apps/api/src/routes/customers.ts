// Customers: list, profile with ID and bills on file, and every deal and loan for them.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { HttpError, PHONE_RE, cleanPhone, text } from "../lib/http";
import { removeFile, saveFile, filesOf, logEvent } from "../lib/evidence";
import { readPhoto } from "../services/vision";
import { ageOn } from "../domain/people";
import { fmtPaise } from "../domain/units";

export const customers = new Hono<AppEnv>();

const DEMO_READINGS: Record<string, Record<string, unknown>> = {
  id_doc: { docType: "aadhaar", name: "Kamla Devi", dob: "1968-05-12", last4: "4821" },
};

customers.get("/", async c => {
  const q = text(c.req.query("q"), 60);
  const like = `%${q}%`;
  const rows = await c.get("sql")`
    select cu.id, cu.name, cu.phone, cu.address, cu.dob, cu.id_doc_type, cu.created_at,
      (select count(*)::int from deals d where d.customer_id = cu.id) as deals,
      (select count(*)::int from loans l join deals d on d.id = l.deal_id where d.customer_id = cu.id and l.status = 'active') as active_loans,
      (select max(d.created_at) from deals d where d.customer_id = cu.id) as last_deal
    from customers cu
    where cu.shop_id = ${c.get("shop").id} and (${q} = '' or cu.name ilike ${like} or cu.phone like ${like})
    order by coalesce((select max(d.created_at) from deals d where d.customer_id = cu.id), cu.created_at) desc
    limit 200`;
  return c.json(rows.map(r => ({ id: r.id, name: r.name, phone: r.phone, address: r.address, idOnFile: !!r.id_doc_type, deals: r.deals, activeLoans: r.active_loans, lastDeal: r.last_deal })));
});

customers.post("/", async c => {
  const b = await c.req.json().catch(() => ({}));
  const name = text(b.name, 80), phone = cleanPhone(b.phone), address = text(b.address, 200);
  if (!name) throw new HttpError(400, "customer name is required", "name");
  if (!PHONE_RE.test(phone)) throw new HttpError(400, "mobile must be 10 digits", "phone");
  if (!address) throw new HttpError(400, "address is required", "address");
  const sql = c.get("sql"), shop = c.get("shop");
  const [dup] = await sql`select id from customers where shop_id = ${shop.id} and phone = ${phone}`;
  if (dup) throw new HttpError(409, "a customer with this mobile already exists", "phone");
  const [row] = await sql`insert into customers (shop_id, name, phone, address) values (${shop.id}, ${name}, ${phone}, ${address}) returning id`;
  await logEvent(sql, shop.id, { type: "customer", id: row.id }, "jeweller", "created");
  return c.json({ id: row.id }, 201);
});

async function profile(c: any, id: string) {
  const sql = c.get("sql"), shop = c.get("shop");
  const [cu] = await sql`select * from customers where id = ${id} and shop_id = ${shop.id}`;
  if (!cu) throw new HttpError(404, "customer not found");
  const deals = await sql`select id, section, mode, status, paused, result, created_at, data->>'itemKind' as item from deals where customer_id = ${id} order by created_at desc`;
  const loans = await sql`select l.*, d.data->>'itemKind' as item from loans l join deals d on d.id = l.deal_id where d.customer_id = ${id} order by l.started_at desc`;
  const age = cu.dob ? ageOn(new Date(cu.dob).toISOString(), new Date().toISOString()) : null;
  return {
    id: cu.id, name: cu.name, phone: cu.phone, address: cu.address, createdAt: cu.created_at,
    idDoc: cu.id_doc_type ? { type: cu.id_doc_type, last4: cu.id_last4, dob: cu.dob ? new Date(cu.dob).toISOString().slice(0, 10) : null, age, minor: age !== null && age < 18 } : null,
    files: await filesOf(sql, c.env, "customer", id),
    deals: deals.map((d: any) => ({ id: d.id, section: d.section, mode: d.mode, status: d.status, paused: d.paused, item: d.item, amount: d.result?.balance?.amount ?? null, who: d.result?.balance?.who ?? null, createdAt: d.created_at })),
    loans: loans.map((l: any) => ({ id: l.id, dealId: l.deal_id, item: l.item, principal: fmtPaise(BigInt(l.principal_paise)), status: l.status, dueAt: l.due_at, startedAt: l.started_at })),
  };
}

customers.get("/:id", async c => c.json(await profile(c, c.req.param("id"))));

customers.put("/:id", async c => {
  const b = await c.req.json().catch(() => ({}));
  const name = text(b.name, 80), address = text(b.address, 200);
  if (!name) throw new HttpError(400, "customer name is required", "name");
  const [row] = await c.get("sql")`update customers set name = ${name}, address = ${address || null} where id = ${c.req.param("id")} and shop_id = ${c.get("shop").id} returning id`;
  if (!row) throw new HttpError(404, "customer not found");
  return c.json(await profile(c, row.id));
});

// Aadhaar / PAN photo: date of birth and the last 4 digits are read and kept; the full number never is.
customers.post("/:id/id-document", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const [cu] = await sql`select id from customers where id = ${id} and shop_id = ${shop.id}`;
  if (!cu) throw new HttpError(404, "customer not found");
  const b = await c.req.json().catch(() => ({}));
  const simulate = b.simulate === true;
  if (simulate && !shop.is_demo) throw new HttpError(403, "simulated readings are only allowed in the demo shop");
  const file = await saveFile(sql, c.env, shop, { type: "customer", id }, "id_doc", String(b.dataUrl ?? ""), { simulated: simulate });
  let r: any;
  try { r = simulate ? DEMO_READINGS.id_doc : await readPhoto(c.env, "id_doc", file.mime, file.base64); }
  catch (e) { await removeFile(sql, { type: "customer", id }, file.id, "could not be read"); throw e; }
  // Some Aadhaar cards print only the year of birth: count it as 31 December of that year, so the age is never overstated
  let dob = typeof r?.dob === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.dob) ? r.dob : null;
  let yobOnly = false;
  const y = Number(r?.yearOfBirth);
  if (!dob && y >= 1900 && y <= new Date().getFullYear()) { dob = `${y}-12-31`; yobOnly = true; }
  if (!dob) {
    // the photo is not kept, so the jeweller can simply take it again
    await removeFile(sql, { type: "customer", id }, file.id, "date of birth not readable");
    throw new HttpError(422, "Date of birth could not be read. Photograph only the card part (with DOB) close up and straight, in good light, and try again.");
  }
  const type = ["aadhaar", "pan"].includes(String(r.docType).toLowerCase()) ? String(r.docType).toLowerCase() : "other";
  const last4 = String(r.last4 ?? "").replace(/\s/g, "").slice(-4) || null;
  await sql`update customers set id_doc_type = ${type}, id_last4 = ${last4}, dob = ${dob} where id = ${id}`;
  await logEvent(sql, shop.id, { type: "customer", id }, "jeweller", "id-document", `${type} ending ${last4 ?? "?"}${yobOnly ? ", year of birth only" : ""}${simulate ? " (SIMULATED reading)" : ""}`);
  return c.json(await profile(c, id));
});

// Remove a wrong ID photo. The details read from it are cleared; the removal is written to the timeline.
customers.post("/:id/files/:fileId/remove", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const [cu] = await sql`select id from customers where id = ${id} and shop_id = ${shop.id}`;
  if (!cu) throw new HttpError(404, "customer not found");
  const f = await removeFile(sql, { type: "customer", id }, c.req.param("fileId"), "removed by jeweller");
  if (f.kind === "id_doc") {
    const [left] = await sql`select id from files where owner_type = 'customer' and owner_id = ${id} and kind = 'id_doc' and deleted_at is null limit 1`;
    if (!left) await sql`update customers set id_doc_type = null, id_last4 = null, dob = null where id = ${id}`;
  }
  await logEvent(sql, shop.id, { type: "customer", id }, "jeweller", "upload-removed", f.kind);
  return c.json(await profile(c, id));
});
