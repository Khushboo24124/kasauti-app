// "Something looks wrong" messages from customers, and the shop's reply. The record itself never changes here.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { HttpError, text } from "../lib/http";
import { logEvent } from "../lib/evidence";

export const concerns = new Hono<AppEnv>();

concerns.get("/", async c => {
  const rows = await c.get("sql")`
    select k.id, k.deal_id, k.file_id, k.message, k.reply, k.replied_at, k.created_at, a.name, f.kind as file_kind
    from concerns k join customer_accounts a on a.id = k.account_id left join files f on f.id = k.file_id
    where k.shop_id = ${c.get("shop").id} order by (k.reply is null) desc, k.created_at desc limit 100`;
  return c.json(rows.map((k: any) => ({ id: k.id, dealId: k.deal_id, fileId: k.file_id, fileKind: k.file_kind, message: k.message, reply: k.reply, repliedAt: k.replied_at, at: k.created_at, customer: k.name })));
});

concerns.post("/:id/reply", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const b = await c.req.json().catch(() => ({}));
  const reply = text(b.reply, 600);
  if (reply.length < 2) throw new HttpError(400, "write a reply", "reply");
  const [k] = await sql`update concerns set reply = ${reply}, replied_at = now() where id = ${c.req.param("id")} and shop_id = ${shop.id} returning deal_id`.catch(() => []);
  if (!k) throw new HttpError(404, "message not found");
  await logEvent(sql, shop.id, { type: "deal", id: k.deal_id }, "jeweller", "concern reply", reply);
  return c.json({ ok: true });
});
