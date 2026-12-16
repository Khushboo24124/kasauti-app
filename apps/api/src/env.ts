import type { Sql } from "./db/client";

export type Env = {
  DATABASE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_FALLBACK_MODEL?: string;
  WHATSAPP_OTP_TEMPLATE?: string;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  SIGNING_SECRET?: string;
};

export type Shop = {
  id: string; name: string; owner_name: string; phone: string; city: string; gstin: string | null; bis_reg: string | null;
  is_demo: boolean; sell_rate24_paise: bigint | null; buy_rate24_paise: bigint | null; rate_set_at: Date | null; karat_rates: Record<string, { buy: string; sell: string }> | null;
  melt_loss_mg_per_g: number; refining_bp: number; margin_bp: number; making_bp: number; ltv_bp: number; interest_bp_month: number;
};

export type Account = { id: string; phone: string; name: string; address: string | null; ai_day: string | null; ai_count: number };
export type AppEnv = { Bindings: Env; Variables: { sql: Sql; shop: Shop; account: Account } };

export const secretOf = (env: Env) => {
  if (!env.SIGNING_SECRET || env.SIGNING_SECRET.length < 32) throw new Error("SIGNING_SECRET is missing or too short");
  return env.SIGNING_SECRET;
};
