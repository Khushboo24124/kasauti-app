// Kasauti API: Hono on Cloudflare Workers, Postgres (Supabase) for data.
import { Hono } from "hono";
import type { AppEnv, Shop } from "./env";
import { secretOf } from "./env";
import { connect } from "./db/client";
import { HttpError, toResponse } from "./lib/http";
import { readToken } from "./lib/crypto";
import { auth } from "./routes/auth";
import { settings } from "./routes/settings";

export type { Env } from "./env";

const app = new Hono<AppEnv>().basePath("/api");

app.get("/health", c => c.json({ ok: true, time: new Date().toISOString() }));

// one database connection per request, closed when the response is done
app.use("*", async (c, next) => {
  const sql = connect(c.env.DATABASE_URL);
  c.set("sql", sql);
  try { await next(); } finally { c.executionCtx?.waitUntil?.(sql.end({ timeout: 2 })) ?? (await sql.end({ timeout: 2 })); }
});

app.route("/auth", auth);

// everything under /api/shop needs a signed shop session
app.use("/shop/*", async (c, next) => {
  const token = (c.req.header("authorization") ?? "").replace(/^Bearer\s+/i, "") || null;
  const id = await readToken(secretOf(c.env), token);
  if (!id) throw new HttpError(401, "please log in again");
  const [shop] = await c.get("sql")`select * from shops where id = ${id}`;
  if (!shop) throw new HttpError(401, "please log in again");
  c.set("shop", shop as Shop);
  await next();
});
app.route("/shop/settings", settings);

app.notFound(c => c.json({ error: "not found" }, 404));
app.onError((err, c) => { const r = toResponse(err); return c.json(r.body, r.status as any); });

export default app;
