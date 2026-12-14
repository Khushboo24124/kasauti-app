// Saving evidence files, signed links to view them, and the event log.
import type { Env, Shop } from "../env";
import type { Sql } from "../db/client";
import { secretOf } from "../env";
import { hmac, safeEqual, randomId } from "./crypto";
import { HttpError } from "./http";
import { dataUrlToBytes, putFile } from "../services/storage";

const MAX_BYTES = { image: 4_000_000, audio: 2_000_000, video: 8_000_000 };

export async function saveFile(sql: Sql, env: Env, shop: Shop, owner: { type: string; id: string }, kind: string, dataUrl: string, meta: unknown = null) {
  const f = dataUrlToBytes(dataUrl);
  if (!f) throw new HttpError(400, "the file could not be read; take the photo again");
  const family = f.mime.split("/")[0] as keyof typeof MAX_BYTES;
  if (!(family in MAX_BYTES)) throw new HttpError(400, "only photos, voice notes and videos can be attached");
  if (f.bytes.length > MAX_BYTES[family]) throw new HttpError(413, family === "video" ? "video too long: keep it under 10 seconds" : "file too large: retake the photo");
  const ext = f.mime.split("/")[1].split(/[;+]/)[0].replace("jpeg", "jpg");
  const path = `${shop.id}/${owner.type}/${owner.id}/${kind}-${randomId(10)}.${ext}`;
  await putFile(env, path, f.bytes, f.mime);
  const [row] = await sql`insert into files (shop_id, owner_type, owner_id, kind, storage_path, mime, bytes, meta)
    values (${shop.id}, ${owner.type}, ${owner.id}, ${kind}, ${path}, ${f.mime}, ${f.bytes.length}, ${sql.json((meta ?? null) as any)}) returning id`;
  return { id: row.id as string, mime: f.mime, base64: dataUrl.slice(dataUrl.indexOf(",") + 1) };
}

/** A link that opens one file for 2 hours, for the jeweller's screens and the customer's report. */
export async function fileUrl(env: Env, fileId: string) {
  const e = Date.now() + 2 * 3600_000;
  return `/api/files/${fileId}?e=${e}&s=${(await hmac(secretOf(env), `file|${fileId}|${e}`)).slice(0, 22)}`;
}
export async function checkFileUrl(env: Env, fileId: string, e: string, s: string) {
  if (!(Number(e) > Date.now())) return false;
  return safeEqual((await hmac(secretOf(env), `file|${fileId}|${e}`)).slice(0, 22), s);
}
export async function filesOf(sql: Sql, env: Env, type: string, id: string, kinds?: string[]) {
  const rows = kinds
    ? await sql`select id, kind, mime, meta, created_at from files where owner_type = ${type} and owner_id = ${id} and kind = any(${kinds}) order by created_at`
    : await sql`select id, kind, mime, meta, created_at from files where owner_type = ${type} and owner_id = ${id} order by created_at`;
  return Promise.all(rows.map(async f => ({ id: f.id, kind: f.kind, mime: f.mime, meta: f.meta, at: f.created_at, url: await fileUrl(env, f.id) })));
}

export const logEvent = (sql: Sql, shopId: string, owner: { type: string; id: string }, actor: "jeweller" | "customer" | "copilot" | "system", kind: string, note: string | null = null) =>
  sql`insert into events (shop_id, owner_type, owner_id, actor, kind, note) values (${shopId}, ${owner.type}, ${owner.id}, ${actor}, ${kind}, ${note})`;

export const eventsOf = (sql: Sql, type: string, id: string) =>
  sql`select at, actor, kind, note from events where owner_type = ${type} and owner_id = ${id} order by id`;
