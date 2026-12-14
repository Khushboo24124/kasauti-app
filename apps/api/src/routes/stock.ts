// Stock records, HUID / non-HUID tracking and melt checks. Every change is a stock movement.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import type { Sql } from "../db/client";
import { HttpError, text } from "../lib/http";
import { saveFile, filesOf, logEvent } from "../lib/evidence";
import { readPhoto } from "../services/vision";
import { GRADES, HUID_RE, normHuid } from "../domain/gold";
import { mg as parseMg, fmtMg, fmtPaise, fmtBp, abs, parseDec, divRound } from "../domain/units";
import { SIM } from "./deals";

const BUCKETS = ["ready", "old_unmelted", "melted", "pledged", "out", "sold", "returned"] as const;
const LABEL: Record<string, string> = { ready: "Ready jewellery", old_unmelted: "Old gold to melt", melted: "Melted gold", pledged: "Pledged (customers' gold)", out: "Out of the shop", sold: "Sold", returned: "Returned to owner", consumed: "Melted into a lot" };
const fine = (net: bigint, purity: number | null) => (net * BigInt(purity ?? 0)) / 10000n;

export async function move(sql: Sql, shopId: string, item: any, from: string | null, to: string, reason: string, ref: { type: string; id: string } | null = null) {
  await sql`insert into stock_moves (shop_id, item_id, from_bucket, to_bucket, weight_mg, purity_bp, fine_mg, reason, ref_type, ref_id)
    values (${shopId}, ${item.id}, ${from}, ${to}, ${String(item.net_mg)}, ${item.purity_bp}, ${fine(BigInt(item.net_mg), item.purity_bp).toString()}, ${reason}, ${ref?.type ?? null}, ${ref?.id ?? null})`;
}

const itemView = (i: any) => ({
  id: i.id, description: i.description, kind: i.kind, huid: i.huid, bis: i.bis, purity: i.purity_bp ? fmtBp(BigInt(i.purity_bp)) : null, grade: i.purity_bp ? GRADES[String(i.purity_bp)] ?? null : null,
  evidence: i.purity_evidence, grossMg: i.gross_mg ? fmtMg(BigInt(i.gross_mg)) : null, netMg: i.net_mg ? fmtMg(BigInt(i.net_mg)) : null,
  fineMg: i.net_mg ? fmtMg(fine(BigInt(i.net_mg), i.purity_bp)) : null, bucket: i.bucket, bucketLabel: LABEL[i.bucket] ?? i.bucket, source: i.source, dealId: i.deal_id, updatedAt: i.updated_at,
});

export const stock = new Hono<AppEnv>();

stock.get("/summary", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const rows = await sql`select bucket, count(*)::int n, coalesce(sum(net_mg),0) net, coalesce(sum(net_mg * coalesce(purity_bp,0) / 10000),0) fine,
      count(*) filter (where huid is not null)::int huid_n, coalesce(sum(net_mg) filter (where huid is not null),0) huid_net
    from items where shop_id = ${shop.id} group by bucket`;
  const by = Object.fromEntries(rows.map((r: any) => [r.bucket, r]));
  const buckets = BUCKETS.map(b => ({ bucket: b, label: LABEL[b], count: by[b]?.n ?? 0, net: fmtMg(BigInt(by[b]?.net ?? 0)), fine: fmtMg(BigInt(by[b]?.fine ?? 0)), huidCount: by[b]?.huid_n ?? 0, huidNet: fmtMg(BigInt(by[b]?.huid_net ?? 0)) }));
  // the shop's own gold (not pledged customers' gold, not sold) is exposed to the price
  const ownFineMg = ["ready", "old_unmelted", "melted", "out"].reduce((a, b) => a + BigInt(by[b]?.fine ?? 0), 0n);
  const exposure = [100n, 500n, 1000n].map(perG => ({ perG: fmtPaise(perG * 100n), value: fmtPaise(divRound(ownFineMg * perG * 100n, 1000n)) }));
  const gst = await sql`select coalesce(sum((result->'newItem'->>'gst')::numeric),0) total,
      coalesce(sum((result->'newItem'->>'gst')::numeric) filter (where date_trunc('month', updated_at) = date_trunc('month', now())),0) this_month
    from deals where shop_id = ${shop.id} and mode = 'exchange' and status in ('approved','closed')`;
  const melts = await sql`select * from melts where shop_id = ${shop.id} order by at desc limit 20`;
  return c.json({
    buckets, ownFine: fmtMg(ownFineMg), exposure,
    hallmarked: { count: buckets.find(b => b.bucket === "ready")!.huidCount, net: buckets.find(b => b.bucket === "ready")!.huidNet },
    gst: { month: Number(gst[0].this_month).toFixed(2), total: Number(gst[0].total).toFixed(2) },
    melts: melts.map((m: any) => { const diff = BigInt(m.recovered_fine_mg) - BigInt(m.expected_fine_mg); return { id: m.id, at: m.at, pieces: m.item_ids.length, expectedFine: fmtMg(BigInt(m.expected_fine_mg)), recovered: fmtMg(BigInt(m.recovered_mg)), recoveredPurity: fmtBp(BigInt(m.recovered_purity_bp)), recoveredFine: fmtMg(BigInt(m.recovered_fine_mg)), diff: fmtMg(diff), short: diff < 0n }; }),
  });
});

stock.get("/items", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const bucket = c.req.query("bucket") ?? "", huid = c.req.query("huid") ?? "";
  const rows = await sql`select * from items where shop_id = ${shop.id}
    and (${bucket} = '' or bucket = ${bucket})
    and (${huid} = '' or (${huid} = 'yes' and huid is not null) or (${huid} = 'no' and huid is null))
    order by updated_at desc limit 500`;
  return c.json(rows.map(itemView));
});

stock.get("/moves", async c => {
  const rows = await c.get("sql")`select m.*, i.description from stock_moves m left join items i on i.id = m.item_id where m.shop_id = ${c.get("shop").id} order by m.at desc limit 200`;
  return c.json(rows.map((m: any) => ({ at: m.at, item: m.description, from: m.from_bucket ? LABEL[m.from_bucket] : "In", to: m.to_bucket ? LABEL[m.to_bucket] : "Out", net: fmtMg(BigInt(m.weight_mg)), fine: m.fine_mg != null ? fmtMg(BigInt(m.fine_mg)) : null, reason: m.reason, ref: m.ref_id })));
});

// The shop's own stock (opening stock or bought from a supplier). Values are the shop's own entries and labelled so.
stock.post("/items", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const b = await c.req.json().catch(() => ({}));
  const description = text(b.description, 80);
  if (!description) throw new HttpError(400, "describe the piece", "description");
  const grade = String(b.purityBp ?? "");
  if (!(grade in GRADES)) throw new HttpError(400, "choose the purity", "purity");
  const huid = normHuid(b.huid);
  if (huid && !HUID_RE.test(huid)) throw new HttpError(400, "HUID is 6 letters or numbers", "huid");
  const net = parseMg(b.netG, "netG"), gross = b.grossG ? parseMg(b.grossG, "grossG") : net;
  if (gross < net) throw new HttpError(400, "gross weight cannot be less than net weight", "grossG");
  const source = b.source === "purchase" ? "purchase" : "opening";
  try {
    const [it] = await sql`insert into items (shop_id, description, kind, huid, purity_bp, purity_evidence, gross_mg, net_mg, bucket, source)
      values (${shop.id}, ${description}, ${text(b.kind, 30) || null}, ${huid || null}, ${Number(grade)}, ${huid ? "hallmark" : "declared"}, ${gross.toString()}, ${net.toString()}, 'ready', ${source}) returning *`;
    await move(sql, shop.id, it, null, "ready", source === "purchase" ? "bought from supplier" : "opening stock");
    return c.json(itemView(it), 201);
  } catch (e: any) {
    if (String(e?.code) === "23505") throw new HttpError(409, "a piece with this HUID is already in your stock", "huid");
    throw e;
  }
});

// Add or confirm a HUID from a BIS CARE screenshot; the BIS weight is compared with the piece.
stock.post("/items/:id/bis", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const [it] = await sql`select * from items where id = ${id} and shop_id = ${shop.id}`;
  if (!it) throw new HttpError(404, "piece not found");
  const b = await c.req.json().catch(() => ({}));
  const simulate = b.simulate === true;
  if (simulate && !shop.is_demo) throw new HttpError(403, "simulated readings are only allowed in the demo shop");
  const file = await saveFile(sql, c.env, shop, { type: "item", id }, "bis", String(b.dataUrl ?? ""), { simulated: simulate });
  const r: any = simulate ? { ...SIM.bis, huid: b.simulatedHuid ?? SIM.bis.huid, grossWeightG: it.gross_mg ? Number(it.gross_mg) / 1000 : SIM.bis.grossWeightG } : await readPhoto(c.env, "bis", file.mime, file.base64);
  const huid = normHuid(r?.huid);
  if (!HUID_RE.test(huid)) throw new HttpError(422, "HUID not readable on the screenshot");
  const checks: { ok: boolean; text: string }[] = [];
  if (it.gross_mg && r.grossWeightG) { const d = abs(BigInt(it.gross_mg) - parseMg(Number(r.grossWeightG).toFixed(3), "w")); checks.push({ ok: d <= 50n, text: d <= 50n ? `Weight matches BIS (${fmtMg(d)} g)` : `Weight differs from BIS by ${fmtMg(d)} g` }); }
  const bis = { huid, articleType: r.articleType ?? null, purity: r.purity ?? null, grossWeightG: r.grossWeightG ?? null, hallmarkDate: r.hallmarkDate ?? null, ahc: r.ahc ?? null, checks, source: `${simulate ? "SIMULATED" : "read from screenshot"}; not verified with BIS directly` };
  try { await sql`update items set huid = ${huid}, bis = ${sql.json(bis)}, purity_evidence = case when purity_evidence in ('declared') then 'hallmark' else purity_evidence end, updated_at = now() where id = ${id}`; }
  catch (e: any) { if (String(e?.code) === "23505") throw new HttpError(409, "another piece in your stock already has this HUID"); throw e; }
  await logEvent(sql, shop.id, { type: "item", id }, "jeweller", "huid-added", huid);
  const [fresh] = await sql`select * from items where id = ${id}`;
  return c.json(itemView(fresh));
});

stock.get("/items/:id", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const [it] = await sql`select * from items where id = ${id} and shop_id = ${shop.id}`;
  if (!it) throw new HttpError(404, "piece not found");
  const moves = await sql`select at, from_bucket, to_bucket, reason, ref_id from stock_moves where item_id = ${id} order by at`;
  return c.json({ ...itemView(it), files: await filesOf(sql, c.env, "item", id), moves: moves.map((m: any) => ({ at: m.at, from: m.from_bucket ? LABEL[m.from_bucket] : "In", to: LABEL[m.to_bucket] ?? m.to_bucket, reason: m.reason, ref: m.ref_id })) });
});

// Melt check: fine gold paid for vs fine gold recovered. Weight from the scale photo, purity from the test report.
stock.post("/melts", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const b = await c.req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(b.itemIds) ? b.itemIds.map(String).slice(0, 100) : [];
  if (!ids.length) throw new HttpError(400, "choose the pieces that were melted");
  const items = await sql`select * from items where shop_id = ${shop.id} and id = any(${ids}) and bucket = 'old_unmelted'`;
  if (items.length !== ids.length) throw new HttpError(409, "some pieces are not in 'old gold to melt'");
  const simulate = b.simulate === true;
  if (simulate && !shop.is_demo) throw new HttpError(403, "simulated readings are only allowed in the demo shop");
  const owner = { type: "melt", id: crypto.randomUUID() };
  const wFile = await saveFile(sql, c.env, shop, { type: "item", id: owner.id }, "melt_weight", String(b.weightDataUrl ?? ""), { simulated: simulate });
  const rFile = await saveFile(sql, c.env, shop, { type: "item", id: owner.id }, "melt_report", String(b.reportDataUrl ?? ""), { simulated: simulate });
  const expected = items.reduce((a: bigint, i: any) => a + fine(BigInt(i.net_mg), i.purity_bp), 0n);
  const totalNet = items.reduce((a: bigint, i: any) => a + BigInt(i.net_mg), 0n);
  const w: any = simulate ? { grams: Number(fmtMg(totalNet - totalNet / 100n)) } : await readPhoto(c.env, "weight", wFile.mime, wFile.base64);
  const r: any = simulate ? { purityPct: 83.0, reportNo: "DEMO-MELT", lab: "Demo lab" } : await readPhoto(c.env, "report", rFile.mime, rFile.base64);
  if (!(Number(w?.grams) > 0)) throw new HttpError(422, "melted weight not readable on the scale photo");
  if (!(Number(r?.purityPct) >= 37.5)) throw new HttpError(422, "purity not readable on the report");
  const recMg = parseMg(Number(w.grams).toFixed(3), "grams"), recBp = parseDec(Number(r.purityPct).toFixed(2), 2, "purity");
  const recFine = fine(recMg, Number(recBp));
  const evidence = { weightSource: simulate ? "SIMULATED" : "read from photo", reportNo: r.reportNo ?? null, lab: r.lab ?? null };
  const out = await sql.begin(async (tx: any) => {
    for (const i of items) { await tx`update items set bucket = 'consumed', updated_at = now() where id = ${i.id}`; await move(tx, shop.id, i, "old_unmelted", "consumed", "melted", owner); }
    const [lot] = await tx`insert into items (shop_id, description, kind, purity_bp, purity_evidence, gross_mg, net_mg, bucket, source)
      values (${shop.id}, ${`Melted lot (${items.length} pieces)`}, 'lot', ${Number(recBp)}, ${simulate ? "simulated" : "lab"}, ${recMg.toString()}, ${recMg.toString()}, 'melted', 'deal') returning *`;
    await move(tx, shop.id, lot, null, "melted", "melted lot", owner);
    const [m] = await tx`insert into melts (id, shop_id, item_ids, expected_fine_mg, recovered_mg, recovered_purity_bp, recovered_fine_mg, lot_item_id, evidence)
      values (${owner.id}, ${shop.id}, ${ids}, ${expected.toString()}, ${recMg.toString()}, ${Number(recBp)}, ${recFine.toString()}, ${lot.id}, ${tx.json(evidence)}) returning *`;
    return m;
  });
  const diff = recFine - expected;
  return c.json({ id: out.id, expectedFine: fmtMg(expected), recovered: fmtMg(recMg), recoveredPurity: fmtBp(recBp), recoveredFine: fmtMg(recFine), diff: fmtMg(diff), short: diff < 0n, evidence }, 201);
});
