// Gold loans: what is owed today, payments (interest first), overdue and default.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import type { Sql } from "../db/client";
import { HttpError, text } from "../lib/http";
import { logEvent } from "../lib/evidence";
import { outstanding } from "../domain/loan";
import { paise, fmtPaise } from "../domain/units";

export async function outstandingOf(sql: Sql, loan: any, asOf = Date.now()) {
  const pays = await sql`select amount_paise, paid_at from loan_payments where loan_id = ${loan.id} order by paid_at`;
  return outstanding({ principal: BigInt(loan.principal_paise), interestBpMonth: BigInt(loan.interest_bp_month), startedAt: new Date(loan.started_at).getTime() },
    pays.map((p: any) => ({ at: new Date(p.paid_at).getTime(), paise: BigInt(p.amount_paise) })), asOf);
}

async function view(sql: Sql, loan: any) {
  const o = await outstandingOf(sql, loan);
  const overdue = loan.status === "active" && new Date(loan.due_at) < new Date();
  const payments = await sql`select amount_paise, kind, mode, paid_at, note from loan_payments where loan_id = ${loan.id} order by paid_at`;
  return {
    id: loan.id, dealId: loan.deal_id, customer: loan.customer, customerId: loan.customer_id, item: loan.item, status: loan.status, overdue,
    startedAt: loan.started_at, dueAt: loan.due_at, termMonths: loan.term_months,
    principal: fmtPaise(BigInt(loan.principal_paise)), interestPctMonth: (loan.interest_bp_month / 100).toFixed(2),
    owed: { principal: fmtPaise(o.principal), interest: fmtPaise(o.interestDue), total: fmtPaise(o.total), interestPaid: fmtPaise(o.interestPaid), principalPaid: fmtPaise(o.principalPaid) },
    payments: payments.map((p: any) => ({ amount: fmtPaise(BigInt(p.amount_paise)), kind: p.kind, mode: p.mode, at: p.paid_at, note: p.note })),
  };
}

const base = (sql: Sql) => sql`select l.*, cu.name as customer, cu.id as customer_id, d.data->>'itemKind' as item from loans l join deals d on d.id = l.deal_id join customers cu on cu.id = d.customer_id`;

export const loans = new Hono<AppEnv>();

loans.get("/", async c => {
  const sql = c.get("sql");
  const rows = await sql`${base(sql)} where l.shop_id = ${c.get("shop").id} order by l.status = 'active' desc, l.due_at`;
  return c.json(await Promise.all(rows.map((l: any) => view(sql, l))));
});

loans.get("/:id", async c => {
  const sql = c.get("sql");
  const [l] = await sql`${base(sql)} where l.id = ${c.req.param("id")} and l.shop_id = ${c.get("shop").id}`;
  if (!l) throw new HttpError(404, "loan not found");
  return c.json(await view(sql, l));
});

loans.post("/:id/payments", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const [l] = await sql`${base(sql)} where l.id = ${c.req.param("id")} and l.shop_id = ${shop.id}`;
  if (!l) throw new HttpError(404, "loan not found");
  if (l.status !== "active") throw new HttpError(409, "this loan is closed");
  const b = await c.req.json().catch(() => ({}));
  const amount = paise(b.amount, "amount", { min: 100n });
  if (!["cash", "bank", "upi"].includes(b.mode)) throw new HttpError(400, "choose how it was paid", "mode");
  const before = await outstandingOf(sql, l);
  if (amount > before.total) throw new HttpError(400, `only ₹${fmtPaise(before.total)} is due`, "amount");
  const toInterest = amount < before.interestDue ? amount : before.interestDue;
  await sql`insert into loan_payments (loan_id, amount_paise, kind, mode, note) values (${l.id}, ${amount.toString()}, ${toInterest === amount ? "interest" : "principal"}, ${b.mode}, ${text(b.note, 200) || null})`;
  await logEvent(sql, shop.id, { type: "deal", id: l.deal_id }, "jeweller", "loan-payment", `₹${fmtPaise(amount)} by ${b.mode}`);
  return c.json(await view(sql, l));
});

// Default: only after the due date, with the notice recorded. The piece then moves to the shop's old gold.
loans.post("/:id/default", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const [l] = await sql`${base(sql)} where l.id = ${c.req.param("id")} and l.shop_id = ${shop.id}`;
  if (!l) throw new HttpError(404, "loan not found");
  if (l.status !== "active") throw new HttpError(409, "this loan is closed");
  if (new Date(l.due_at) > new Date()) throw new HttpError(409, "a loan can be marked defaulted only after its due date");
  const b = await c.req.json().catch(() => ({}));
  const notice = text(b.notice, 300);
  if (notice.length < 10) throw new HttpError(400, "record how and when the customer was given notice", "notice");
  await sql.begin(async (tx: any) => {
    await tx`update loans set status = 'defaulted' where id = ${l.id}`;
    const its = await tx`update items set bucket = 'old_unmelted', updated_at = now() where deal_id = ${l.deal_id} and bucket = 'pledged' returning id, net_mg, purity_bp`;
    for (const it of its) await tx`insert into stock_moves (shop_id, item_id, from_bucket, to_bucket, weight_mg, purity_bp, fine_mg, reason, ref_type, ref_id)
      values (${shop.id}, ${it.id}, 'pledged', 'old_unmelted', ${it.net_mg}, ${it.purity_bp}, ${((BigInt(it.net_mg) * BigInt(it.purity_bp ?? 0)) / 10000n).toString()}, 'loan defaulted', 'deal', ${l.deal_id})`;
    await tx`insert into events (shop_id, owner_type, owner_id, actor, kind, note) values (${shop.id}, 'deal', ${l.deal_id}, 'jeweller', 'loan-defaulted', ${notice})`;
  });
  return c.json(await view(sql, { ...l, status: "defaulted" }));
});
