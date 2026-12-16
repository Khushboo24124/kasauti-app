// Pages for the customer and the family co-pilot (private links), and signed file links.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { secretOf } from "../env";
import { HttpError, text } from "../lib/http";
import { hmac, safeEqual } from "../lib/crypto";
import { filesOf, eventsOf, logEvent, checkFileUrl } from "../lib/evidence";
import { getFile } from "../services/storage";
import { loadDeal, customerOf, checklist, approve, signingString, articleLabel, countsOf } from "./deals";

export const pub = new Hono<AppEnv>();


/** The record as the customer, the family co-pilot and the customer app see it: read-only, phone masked. */
export async function publicDealView(sql: any, env: any, row: any, data: any, role: string, opts: { voice?: boolean } = {}) {
  const [shop] = await sql`select name, city, gstin, bis_reg, is_demo, phone from shops where id = ${row.shop_id}`;
  const cu = await customerOf(sql, row.customer_id);
  const files = await filesOf(sql, env, "deal", row.id);
  const verified = row.signature ? safeEqual(row.signature, await hmac(secretOf(env), signingString(row, row.signed, row.result))) : null;
  const [loan] = row.mode === "pledge" ? await sql`select status, due_at, principal_paise from loans where deal_id = ${row.id}` : [];
  return {
    id: row.id, role, mode: row.mode, status: row.status, paused: row.paused, otpPurpose: row.otp_purpose, createdAt: row.created_at, updatedAt: row.updated_at,
    shop: { name: shop.name, city: shop.city, gstin: shop.gstin, bisReg: shop.bis_reg, isDemo: shop.is_demo, ...(opts.voice ? { phone: shop.phone } : {}) },
    customer: { name: cu.name, phone: `xxxxxx${String(cu.phone).slice(-4)}`, idDoc: cu.id_doc_type ? { type: cu.id_doc_type, last4: cu.id_last4 } : null },
    copilot: row.copilot_name ? { name: row.copilot_name } : null,
    data: { ...data, rates: undefined, articles: (data.articles ?? []).map((a: any) => ({ ...a, label: articleLabel(data, a), counts: countsOf(files, a.id) })) }, result: row.result, loan: loan ? { status: loan.status, dueAt: loan.due_at } : null,
    files,   // the jeweller's voice verdict is part of the record: the customer and the co-pilot hear it too
    events: await eventsOf(sql, "deal", row.id), signed: !!row.signature, verified, checklist: checklist(row, data, cu, files),
  };
}

pub.get("/deals/:id", async c => {
  const sql = c.get("sql");
  const k = c.req.query("k") ?? "";
  const { row, data } = await loadDeal(sql, null, c.req.param("id").toUpperCase());
  const role = safeEqual(k, row.view_key) ? "customer" : row.copilot_key && safeEqual(k, row.copilot_key) ? "copilot" : null;
  if (!role) throw new HttpError(404, "deal not found");
  return c.json(await publicDealView(sql, c.env, row, data, role));
});

pub.post("/deals/:id/copilot", async c => {
  const sql = c.get("sql");
  const b = await c.req.json().catch(() => ({}));
  const { row } = await loadDeal(sql, null, c.req.param("id").toUpperCase());
  if (!row.copilot_key || !safeEqual(String(b.k ?? ""), row.copilot_key)) throw new HttpError(403, "this is not the family co-pilot link");
  if (["closed", "released", "stopped"].includes(row.status)) throw new HttpError(409, "this deal is closed");
  const note = text(b.note, 300) || null, who = { type: "deal", id: row.id };
  if (b.action === "pause") { await sql`update deals set paused = true where id = ${row.id}`; await logEvent(sql, row.shop_id, who, "copilot", "paused", note); }
  else if (b.action === "resume") { await sql`update deals set paused = false where id = ${row.id}`; await logEvent(sql, row.shop_id, who, "copilot", "resumed", note); }
  else if (b.action === "approve") {
    if (row.paused) throw new HttpError(409, "resume the deal first");
    if (!["otp1", "result", "otp2", "melt", "unlock"].includes(row.otp_purpose)) throw new HttpError(409, "nothing is waiting for approval right now");
    await approve(sql, c.env, row, row.otp_purpose, "copilot");
  } else throw new HttpError(400, "unknown action");
  return c.json({ ok: true });
});

pub.get("/files/:id", async c => {
  const id = c.req.param("id");
  if (!(await checkFileUrl(c.env, id, c.req.query("e") ?? "", c.req.query("s") ?? ""))) throw new HttpError(403, "link expired");
  const [f] = await c.get("sql")`select storage_path, mime from files where id = ${id}`;
  if (!f) throw new HttpError(404, "file not found");
  const got = await getFile(c.env, f.storage_path);
  if (!got) throw new HttpError(404, "file not found");
  return new Response(got.bytes as any, { headers: { "content-type": f.mime, "cache-control": "private, max-age=3600" } });
});
