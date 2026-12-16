// Brings the live database up to date by itself, so no one has to run SQL in Supabase by hand.
// Once per Worker instance, it checks whether migrations 0004 (customer app) and 0005 (market rates) are in;
// any that is missing is run. Every statement is safe to run again, and a lock keeps two instances from
// running it at the same time. Existing data is kept.
import type { Sql } from "./client";

// copy of supabase/migrations/0004_customer_app.sql
const M0004 = `
-- Customer app: customer accounts (mobile verified by OTP), each shop's QR code, the customer's
-- "something looks wrong" messages to the shop, and which records the customer has already seen.
-- Customers only read; they never change a record. Server-only access (RLS on, no policies).

-- every shop gets its own QR code (printed at the counter)
alter table shops add column if not exists qr_code text;
update shops set qr_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) where qr_code is null;
alter table shops alter column qr_code set default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
alter table shops alter column qr_code set not null;
create unique index if not exists shops_qr_code on shops (qr_code);

create table if not exists customer_accounts (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^[6-9][0-9]{9}$'),
  name text not null,
  address text,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  ai_day date,                              -- assistant use per day (daily limit)
  ai_count int not null default 0
);

create table if not exists customer_login_otps (
  phone text primary key,
  pending_name text not null,
  pending_address text,
  otp_hash text not null,
  expires_at timestamptz not null,
  tries int not null default 0,             -- wrong codes for this OTP
  sent_count int not null default 1,        -- OTPs sent in the current hour
  window_start timestamptz not null default now()
);

create table if not exists concerns (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  deal_id text not null references deals(id),
  account_id uuid not null references customer_accounts(id),
  file_id uuid references files(id),        -- the photo or document it is about, if any
  message text not null,
  reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists concerns_shop on concerns (shop_id, created_at desc);
create index if not exists concerns_deal on concerns (deal_id);

create table if not exists record_seen (
  account_id uuid not null references customer_accounts(id),
  deal_id text not null references deals(id),
  seen_at timestamptz not null default now(),
  primary key (account_id, deal_id)
);

create index if not exists customers_phone on customers (phone);

alter table customer_accounts enable row level security;
alter table customer_login_otps enable row level security;
alter table concerns enable row level security;
alter table record_seen enable row level security;
`;

// copy of supabase/migrations/0005_market_rates.sql
const M0005 = `
-- Today's IBJA benchmark rates for every karat, read from a public page, to show jewellers how far their own
-- rates are from the market. Kept with the date IBJA gave them and when Kasauti read them.
alter table ref_rates add column if not exists karats jsonb;      -- {"9990": "1289450", ...} paise per gram
alter table ref_rates add column if not exists rate_label text;   -- e.g. "14 December 2026, closing (PM)"
`;

let ready: Promise<void> | null = null;

export function ensureSchema(sql: Sql): Promise<void> {
  ready ??= (async () => {
    const [r] = await sql`select to_regclass('public.concerns') is not null and to_regclass('public.record_seen') is not null
      and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shops' and column_name = 'qr_code') as m4,
      exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ref_rates' and column_name = 'karats') as m5`;
    if (r.m4 && r.m5) return;
    await sql.begin(async tx => {
      await tx`select pg_advisory_xact_lock(40040)`;
      if (!r.m4) await tx.unsafe(M0004);
      if (!r.m5) await tx.unsafe(M0005);
    });
    console.log("database updated:", [!r.m4 && "0004 (customer app)", !r.m5 && "0005 (market rates)"].filter(Boolean).join(", "));
  })().catch(e => { ready = null; throw e; });  // try again on the next request
  return ready;
}
