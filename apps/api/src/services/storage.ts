// Evidence files. Production: Supabase Storage (private bucket "evidence") over REST with the secret key.
// Without SUPABASE_URL (local tests) files are kept in memory, so the rest of the app behaves the same.
import type { Env } from "../env";

const BUCKET = "evidence";
const memory = new Map<string, { bytes: Uint8Array; mime: string }>();

export function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([a-z]+\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const bin = atob(m[2]); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime: m[1], bytes };
}

export async function putFile(env: Env, path: string, bytes: Uint8Array, mime: string) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) { memory.set(path, { bytes, mime }); return; }
  const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST", body: bytes,
    headers: { authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`, apikey: env.SUPABASE_SECRET_KEY, "content-type": mime, "x-upsert": "false" },
  });
  if (!r.ok) throw new Error(`storage upload failed (${r.status})`);
}

export async function getFile(env: Env, path: string): Promise<{ bytes: ArrayBuffer | Uint8Array; mime: string } | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return memory.get(path) ?? null;
  const r = await fetch(`${env.SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, { headers: { authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`, apikey: env.SUPABASE_SECRET_KEY } });
  if (!r.ok) return null;
  return { bytes: await r.arrayBuffer(), mime: r.headers.get("content-type") ?? "application/octet-stream" };
}
