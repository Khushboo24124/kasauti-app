-- Kasauti schema v2: melt records and consumed pieces; gold out remembers where each piece came from.
alter table items drop constraint if exists items_bucket_check;
alter table items add constraint items_bucket_check
  check (bucket in ('ready', 'old_unmelted', 'melted', 'pledged', 'out', 'sold', 'returned', 'consumed'));

create table if not exists melts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  at timestamptz not null default now(),
  item_ids uuid[] not null,
  expected_fine_mg bigint not null,     -- fine gold paid for in the pieces melted
  recovered_mg bigint not null,         -- weight of the melted lot, from the scale photo
  recovered_purity_bp int not null,     -- purity of the lot, from the test report
  recovered_fine_mg bigint not null,
  lot_item_id uuid references items(id),
  evidence jsonb
);
alter table melts enable row level security;

alter table gold_out add column if not exists prev_buckets jsonb;
alter table gold_out add column if not exists evidence jsonb;
