// Kasauti API: Hono on Cloudflare Workers. Routes are added per section as each subtask lands.
import { Hono } from "hono";

export type Env = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  GEMINI_API_KEY?: string;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  SIGNING_SECRET?: string;
};

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.get("/health", c => c.json({ ok: true, time: new Date().toISOString() }));

app.onError((err, c) => c.json({ error: err.message }, 500));

export default app;
