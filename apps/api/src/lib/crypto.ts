// Hashing, signing and random ids (Web Crypto, runs on Workers and Node).
const enc = new TextEncoder();

const b64url = (buf: ArrayBuffer | Uint8Array) => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ""; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function hmac(secret: string, msg: string) {
  return b64url(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(msg)));
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I for codes people read aloud
export function randomId(len = 10) {
  const b = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(b, x => ALPHA[x % 32]).join("");
}

export async function hashPin(pin: string, salt = randomId(16)) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100_000 }, key, 256);
  return `${salt}$${b64url(bits)}`;
}
export async function checkPin(pin: string, stored: string) {
  const [salt] = stored.split("$");
  return safeEqual(await hashPin(pin, salt), stored);
}

export async function makeToken(secret: string, shopId: string, days = 30) {
  const exp = Date.now() + days * 86400_000;
  const body = `${shopId}.${exp}`;
  return `${body}.${await hmac(secret, "session|" + body)}`;
}
export async function readToken(secret: string, token: string | null): Promise<string | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  if (!(Number(exp) > Date.now())) return null;
  return safeEqual(await hmac(secret, `session|${id}.${exp}`), sig) ? id : null;
}
