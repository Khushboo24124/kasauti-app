// Kasauti API: Hono on Cloudflare Workers, Postgres (Supabase) for data.
import { Hono } from "hono";
import type { AppEnv, Shop } from "./env";
import { secretOf } from "./env";
import { connect } from "./db/client";
import { ensureSchema } from "./db/ensure";
import { HttpError, toResponse } from "./lib/http";
import { readToken } from "./lib/crypto";
import { auth } from "./routes/auth";
import { settings } from "./routes/settings";
import { customers } from "./routes/customers";
import { deals, scales } from "./routes/deals";
import { loans } from "./routes/loans";
import { stock } from "./routes/stock";
import { goldOut } from "./routes/goldout";
import { pub } from "./routes/public";
import { custAuth, me } from "./routes/me";
import { concerns } from "./routes/concerns";

export type { Env } from "./env";

const app = new Hono<AppEnv>().basePath("/api");

app.get("/health", c => c.json({ ok: true, time: new Date().toISOString() }));

// one database connection per request, closed when the response is done
app.use("*", async (c, next) => {
  const sql = connect(c.env.DATABASE_URL);
  c.set("sql", sql);
  try { await ensureSchema(sql); await next(); } finally { c.executionCtx?.waitUntil?.(sql.end({ timeout: 2 })) ?? (await sql.end({ timeout: 2 })); }
});

app.route("/auth", auth);
app.route("/", pub);
app.route("/cust", custAuth);
app.route("/me", me);

// everything under /api/shop needs a signed shop session
app.use("/shop/*", async (c, next) => {
  const token = (c.req.header("authorization") ?? "").replace(/^Bearer\s+/i, "") || null;
  const id = await readToken(secretOf(c.env), token);
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(401, "please log in again");
  const [shop] = await c.get("sql")`select * from shops where id = ${id}`;
  if (!shop) throw new HttpError(401, "please log in again");
  c.set("shop", shop as Shop);
  await next();
});
app.route("/shop/settings", settings);
app.route("/shop/customers", customers);
app.route("/shop/deals", deals);
app.route("/shop/scales", scales);
app.route("/shop/loans", loans);
app.route("/shop/stock", stock);
app.route("/shop/gold-out", goldOut);
app.route("/shop/concerns", concerns);

app.notFound(c => c.json({ error: "not found" }, 404));
app.onError((err, c) => { const r = toResponse(err); return c.json(r.body, r.status as any); });

export default app;
