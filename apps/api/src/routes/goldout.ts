// Gold that leaves the shop: karigars, hallmarking centres, labs / testing shops, refiners.
// Weight out and weight back are read from scale photos and compared; short returns and overdue items are flagged.
import { Hono } from "hono";
import type { AppEnv } from "../env";
import type { Sql } from "../db/client";
import { HttpError, PHONE_RE, cleanPhone, text } from "../lib/http";
import { saveFile, filesOf, logEvent } from "../lib/evidence";
import { readPhoto } from "../services/vision";
import { HUID_RE, normHuid } from "../domain/gold";
import { mg as parseMg, fmtMg, parseDec } from "../domain/units";
import { move } from "./stock";

const DEST = ["karigar", "hallmarking", "lab", "refiner", "other"] as const;
const DEST_LABEL: Record<string, string> = { karigar: "Karigar", hallmarking: "Hallmarking centre", lab: "Lab / testing shop", refiner: "Refiner", other: "Other" };

async function view(sql: Sql, env: any, g: any) {
  const items = await sql`select i.id, i.description, i.huid, i.net_mg, i.bucket from gold_out_items gi join items i on i.id = gi.item_id where gi.gold_out_id = ${g.id}`;
  const out = BigInt(g.out_weight_mg), back = g.back_weight_mg != null ? BigInt(g.back_weight_mg) : null;
  const loss = back != null ? out - back : null;
  return {
    id: g.id, destination: g.destination, destinationLabel: DEST_LABEL[g.destination], party: g.party_name, partyPhone: g.party_phone, purpose: g.purpose,
    sentAt: g.sent_at, expectedBack: g.expected_back, status: g.status, overdue: g.status === "out" && g.expected_back && new Date(g.expected_back) < new Date(new Date().toDateString()),
    out: fmtMg(out), allowedLoss: fmtMg(BigInt(g.allowed_loss_mg)), back: back != null ? fmtMg(back) : null, loss: loss != null ? fmtMg(loss) : null,
    backAt: g.back_at, backNote: g.back_note, evidence: g.evidence,
    items: items.map((i: any) => ({ id: i.id, description: i.description, huid: i.huid, net: fmtMg(BigInt(i.net_mg)), bucket: i.bucket })),
    files: await filesOf(sql, env, "gold_out", g.id),
  };
}

export const goldOut = new Hono<AppEnv>();

goldOut.get("/", async c => {
  const sql = c.get("sql");
  const rows = await sql`select * from gold_out where shop_id = ${c.get("shop").id} order by status = 'out' desc, sent_at desc limit 200`;
  return c.json(await Promise.all(rows.map((g: any) => view(sql, c.env, g))));
});

goldOut.get("/:id", async c => {
  const [g] = await c.get("sql")`select * from gold_out where id = ${c.req.param("id")} and shop_id = ${c.get("shop").id}`;
  if (!g) throw new HttpError(404, "record not found");
  return c.json(await view(c.get("sql"), c.env, g));
});

goldOut.post("/", async c => {
  const sql = c.get("sql"), shop = c.get("shop");
  const b = await c.req.json().catch(() => ({}));
  if (!DEST.includes(b.destination)) throw new HttpError(400, "choose where the gold is going", "destination");
  const party = text(b.partyName, 80), purpose = text(b.purpose, 120);
  if (!party) throw new HttpError(400, "name of the karigar, centre or lab is required", "partyName");
  if (!purpose) throw new HttpError(400, "write the purpose (make, hallmark, test, refine...)", "purpose");
  const phone = b.partyPhone ? cleanPhone(b.partyPhone) : "";
  if (phone && !PHONE_RE.test(phone)) throw new HttpError(400, "mobile must be 10 digits", "partyPhone");
  const ids: string[] = Array.isArray(b.itemIds) ? b.itemIds.map(String).slice(0, 200) : [];
  if (!ids.length) throw new HttpError(400, "choose the pieces or lot being sent");
  const items = await sql`select * from items where shop_id = ${shop.id} and id = any(${ids}) and bucket in ('ready', 'old_unmelted', 'melted')`;
  if (items.length !== ids.length) throw new HttpError(409, "some pieces are not in the shop right now");
  const simulate = b.simulate === true;
  if (simulate && !shop.is_demo) throw new HttpError(403, "simulated readings are only allowed in the demo shop");
  const expectedBack = b.expectedBack ? String(b.expectedBack).slice(0, 10) : null;
  const allowedLoss = b.allowedLossG ? parseDec(b.allowedLossG, 3, "allowedLossG") : 0n;
  const id = crypto.randomUUID();
  const wf = await saveFile(sql, c.env, shop, { type: "gold_out", id }, "out_weight", String(b.weightDataUrl ?? ""), { simulated: simulate });
  for (const p of (Array.isArray(b.photos) ? b.photos.slice(0, 4) : [])) await saveFile(sql, c.env, shop, { type: "gold_out", id }, "out_photo", String(p), { simulated: simulate });
  const totalNet = items.reduce((a: bigint, i: any) => a + BigInt(i.net_mg), 0n);
  const w: any = simulate ? { grams: Number(fmtMg(totalNet)) } : await readPhoto(c.env, "weight", wf.mime, wf.base64);
  if (!(Number(w?.grams) > 0)) throw new HttpError(422, "weight not readable on the scale photo; retake it");
  const outMg = parseMg(Number(w.grams).toFixed(3), "grams");
  await sql.begin(async (tx: any) => {
    await tx`insert into gold_out (id, shop_id, destination, party_name, party_phone, purpose, expected_back, out_weight_mg, allowed_loss_mg, prev_buckets, evidence)
      values (${id}, ${shop.id}, ${b.destination}, ${party}, ${phone || null}, ${purpose}, ${expectedBack}, ${outMg.toString()}, ${allowedLoss.toString()},
        ${tx.json(Object.fromEntries(items.map((i: any) => [i.id, i.bucket])))}, ${tx.json({ outWeight: simulate ? "SIMULATED" : "read from photo", piecesNet: fmtMg(totalNet) })})`;
    for (const i of items) {
      await tx`insert into gold_out_items (gold_out_id, item_id) values (${id}, ${i.id})`;
      await tx`update items set bucket = 'out', updated_at = now() where id = ${i.id}`;
      await move(tx, shop.id, i, i.bucket, "out", `sent to ${DEST_LABEL[b.destination].toLowerCase()} ${party}`, { type: "gold_out", id });
    }
  });
  await logEvent(sql, shop.id, { type: "gold_out", id }, "jeweller", "sent", `${fmtMg(outMg)} g to ${party} for ${purpose}`);
  const [g] = await sql`select * from gold_out where id = ${id}`;
  return c.json(await view(sql, c.env, g), 201);
});

// Return: weight back from a photo. Pieces go back to where they were (karigar work comes back as ready jewellery).
goldOut.post("/:id/return", async c => {
  const sql = c.get("sql"), shop = c.get("shop"), id = c.req.param("id");
  const [g] = await sql`select * from gold_out where id = ${id} and shop_id = ${shop.id}`;
  if (!g) throw new HttpError(404, "record not found");
  if (g.status !== "out") throw new HttpError(409, "already returned");
  const b = await c.req.json().catch(() => ({}));
  const simulate = b.simulate === true;
  if (simulate && !shop.is_demo) throw new HttpError(403, "simulated readings are only allowed in the demo shop");
  const wf = await saveFile(sql, c.env, shop, { type: "gold_out", id }, "back_weight", String(b.weightDataUrl ?? ""), { simulated: simulate });
  for (const p of (Array.isArray(b.photos) ? b.photos.slice(0, 4) : [])) await saveFile(sql, c.env, shop, { type: "gold_out", id }, "back_photo", String(p), { simulated: simulate });
  const w: any = simulate ? { grams: Number(b.simulatedGrams ?? fmtMg(BigInt(g.out_weight_mg) - 5n)) } : await readPhoto(c.env, "weight", wf.mime, wf.base64);
  if (!(Number(w?.grams) > 0)) throw new HttpError(422, "weight not readable on the scale photo; retake it");
  const backMg = parseMg(Number(w.grams).toFixed(3), "grams");
  const loss = BigInt(g.out_weight_mg) - backMg;
  const short = loss > BigInt(g.allowed_loss_mg);
  const huids: Record<string, string> = {};
  for (const [itemId, h] of Object.entries(b.huids ?? {})) { const v = normHuid(h); if (v) { if (!HUID_RE.test(v)) throw new HttpError(400, `HUID ${v} is not 6 letters or numbers`); huids[itemId] = v; } }
  const failed: string[] = Array.isArray(b.failed) ? b.failed.map(String) : [];
  const prev = g.prev_buckets ?? {};
  await sql.begin(async (tx: any) => {
    await tx`update gold_out set status = ${short ? "short" : "back"}, back_at = now(), back_weight_mg = ${backMg.toString()}, back_note = ${text(b.note, 300) || null},
      evidence = ${tx.json({ ...(g.evidence ?? {}), backWeight: simulate ? "SIMULATED" : "read from photo", failed })} where id = ${id}`;
    const items = await tx`select i.* from gold_out_items gi join items i on i.id = gi.item_id where gi.gold_out_id = ${id}`;
    for (const i of items) {
      const to = g.destination === "karigar" ? "ready" : prev[i.id] ?? "ready";
      if (huids[i.id]) await tx`update items set huid = ${huids[i.id]}, purity_evidence = 'hallmark' where id = ${i.id}`;
      // a single lot sent to a karigar comes back as the finished piece, at the weight read on return
      if (items.length === 1 && g.destination === "karigar") { await tx`update items set net_mg = ${backMg.toString()}, gross_mg = ${backMg.toString()} where id = ${i.id}`; i.net_mg = backMg.toString(); }
      await tx`update items set bucket = ${to}, updated_at = now() where id = ${i.id}`;
      await move(tx, shop.id, i, "out", to, `back from ${DEST_LABEL[g.destination].toLowerCase()} ${g.party_name}${failed.includes(i.id) ? " (failed hallmarking)" : ""}`, { type: "gold_out", id });
    }
  });
  await logEvent(sql, shop.id, { type: "gold_out", id }, "jeweller", short ? "returned-short" : "returned", `${fmtMg(backMg)} g back; ${fmtMg(loss)} g less than sent${short ? " (more than allowed)" : ""}`);
  const [fresh] = await sql`select * from gold_out where id = ${id}`;
  return c.json(await view(sql, c.env, fresh));
});
