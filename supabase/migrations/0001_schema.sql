-- Kasauti schema v1. Run once in Supabase SQL Editor.
-- Units: money in paise (bigint), weight in milligrams (bigint), purity and percentages in basis points (9160 = 91.60%).
-- Every table has Row Level Security on and no public policies: only the server (secret key) can read or write.

create extension if not exists pgcrypto;

-- ---------- shops ----------
create table shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_name text not null,
  phone text not null unique,
  city text not null,
  gstin text,
  bis_reg text,
  pin_hash text not null,
  is_demo boolean not null default false,
  sell_rate24_paise bigint,                 -- shop's selling rate, 24K per gram
  buy_rate24_paise bigint,                  -- shop's buying rate for old gold, 24K per gram
  rate_set_at timestamptz,
  melt_loss_mg_per_g int not null default 15 check (melt_loss_mg_per_g between 0 and 100),
  refining_bp int not null default 100 check (refining_bp between 0 and 1000),
  margin_bp int not null default 300 check (margin_bp between 0 and 2000),
  making_bp int not null default 1500 check (making_bp between 0 and 5000),
  ltv_bp int not null default 7500 check (ltv_bp between 0 and 9000),
  interest_bp_month int not null default 150 check (interest_bp_month between 0 and 500),
  created_at timestamptz not null default now()
);

-- ---------- reference rate (international price + duty) ----------
create table ref_rates (
  id bigint generated always as identity primary key,
  fetched_at timestamptz not null default now(),
  rate24_paise bigint not null,
  source text not null
);

-- ---------- customers ----------
create table customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  name text not null,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  address text,
  id_doc_type text check (id_doc_type in ('aadhaar', 'pan', 'other')),
  id_last4 text,                            -- full ID numbers are never stored
  dob date,
  created_at timestamptz not null default now(),
  unique (shop_id, phone)
);

-- ---------- QR measuring scales issued to a shop ----------
create table scales (
  id text primary key,                      -- printed inside the QR
  shop_id uuid not null references shops(id),
  qr_mm int not null default 30,            -- printed side of the QR, the size reference
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked boolean not null default false
);

-- ---------- deals: old gold exchange (sell / exchange for new) and gold loan ----------
create table deals (
  id text primary key,
  shop_id uuid not null references shops(id),
  customer_id uuid not null references customers(id),
  section text not null check (section in ('exchange', 'loan')),
  mode text not null check (mode in ('sell', 'exchange', 'pledge')),
  status text not null default 'draft'
    check (status in ('draft', 'otp1', 'testing', 'otp2', 'approved', 'closed', 'pledged', 'released', 'stopped')),
  paused boolean not null default false,
  otp_channel text not null default 'whatsapp' check (otp_channel in ('whatsapp', 'sms')),
  copilot_name text,
  copilot_phone text,
  copilot_key text,                         -- family co-pilot's private link
  view_key text not null,                   -- customer's private report link
  data jsonb not null default '{}'::jsonb,  -- evidence readings per step
  result jsonb,                             -- final calculation
  signed jsonb,                             -- data exactly as approved at the final OTP
  signature text,
  otp_hash text, otp_purpose text, otp_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((section = 'loan') = (mode = 'pledge'))
);
create index deals_shop_created on deals (shop_id, created_at desc);
create index deals_customer on deals (customer_id);

-- ---------- gold loans ----------
create table loans (
  id uuid primary key default gen_random_uuid(),
  deal_id text not null unique references deals(id),
  shop_id uuid not null references shops(id),
  principal_paise bigint not null check (principal_paise > 0),
  ltv_bp int not null,
  interest_bp_month int not null,
  term_months int not null check (term_months between 1 and 36),
  started_at timestamptz not null default now(),
  due_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'released', 'defaulted')),
  released_at timestamptz
);
create table loan_payments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references loans(id),
  amount_paise bigint not null check (amount_paise > 0),
  kind text not null check (kind in ('interest', 'principal')),
  mode text not null check (mode in ('cash', 'bank', 'upi')),
  paid_at timestamptz not null default now(),
  note text
);

-- ---------- items: every piece or lot of gold the shop holds or tracks ----------
create table items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  description text not null,
  kind text,                                -- ring, chain, bangle, lot...
  huid text check (huid is null or huid ~ '^[A-Z0-9]{6}$'),
  bis jsonb,                                -- details read from the BIS CARE screenshot
  purity_bp int check (purity_bp between 3750 and 9999),
  purity_evidence text check (purity_evidence in ('lab', 'machine', 'self', 'hallmark', 'declared', 'simulated')),
  gross_mg bigint check (gross_mg > 0),
  net_mg bigint check (net_mg > 0),
  bucket text not null check (bucket in ('ready', 'old_unmelted', 'melted', 'pledged', 'out', 'sold', 'returned')),
  source text not null check (source in ('deal', 'purchase', 'karigar', 'opening')),
  deal_id text references deals(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index items_shop_bucket on items (shop_id, bucket);
create unique index items_shop_huid on items (shop_id, huid) where huid is not null;

-- ---------- stock movements: the ledger behind every stock figure ----------
create table stock_moves (
  id bigint generated always as identity primary key,
  shop_id uuid not null references shops(id),
  item_id uuid references items(id),
  at timestamptz not null default now(),
  from_bucket text, to_bucket text,
  weight_mg bigint not null check (weight_mg > 0),
  purity_bp int,
  fine_mg bigint,                           -- weight × purity
  reason text not null,                     -- old gold bought, sold, melted, sent to karigar...
  ref_type text, ref_id text
);
create index stock_moves_shop_at on stock_moves (shop_id, at desc);

-- ---------- gold out: karigars, hallmarking centres, labs, refiners ----------
create table gold_out (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  destination text not null check (destination in ('karigar', 'hallmarking', 'lab', 'refiner', 'other')),
  party_name text not null,
  party_phone text,
  purpose text not null,
  sent_at timestamptz not null default now(),
  expected_back date,
  out_weight_mg bigint not null check (out_weight_mg > 0),
  out_purity_bp int,
  allowed_loss_mg bigint not null default 0,
  status text not null default 'out' check (status in ('out', 'back', 'short')),
  back_at timestamptz,
  back_weight_mg bigint,
  back_note text
);
create table gold_out_items (
  gold_out_id uuid not null references gold_out(id),
  item_id uuid not null references items(id),
  primary key (gold_out_id, item_id)
);

-- ---------- evidence files (in Supabase Storage) and the event log ----------
create table files (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  owner_type text not null check (owner_type in ('deal', 'customer', 'item', 'gold_out', 'loan')),
  owner_id text not null,
  kind text not null,                       -- id_doc, bill, piece, video, scale, weight, bis, report, test_photo, voice...
  storage_path text not null,
  mime text not null,
  bytes int not null,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index files_owner on files (owner_type, owner_id);

create table events (
  id bigint generated always as identity primary key,
  shop_id uuid not null references shops(id),
  owner_type text not null,
  owner_id text not null,
  at timestamptz not null default now(),
  actor text not null check (actor in ('jeweller', 'customer', 'copilot', 'system')),
  kind text not null,
  note text
);
create index events_owner on events (owner_type, owner_id, id);

-- ---------- lock everything down: server-only access ----------
do $$
declare t text;
begin
  foreach t in array array['shops','ref_rates','customers','scales','deals','loans','loan_payments','items','stock_moves','gold_out','gold_out_items','files','events']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- private bucket for evidence photos, voice notes and videos (max 10 MB per file)
insert into storage.buckets (id, name, public, file_size_limit)
values ('evidence', 'evidence', false, 10485760)
on conflict (id) do nothing;
