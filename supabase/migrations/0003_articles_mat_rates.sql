-- Kasauti schema v3: a rate for every karat, removable and de-duplicated uploads, the A4 scale mat.
alter table shops add column if not exists karat_rates jsonb;      -- {"9990":{"buy":paise,"sell":paise}, "9160":{...}, ...}

alter table files add column if not exists sha256 text;            -- same photo cannot be uploaded twice to one record
alter table files add column if not exists deleted_at timestamptz; -- removed uploads stay in storage and in the timeline
alter table files add column if not exists deleted_note text;
create index if not exists files_owner_hash on files (owner_type, owner_id, sha256);

alter table scales add column if not exists layout text not null default 'qr30';  -- 'a4mat' for the 4-corner mat
alter table scales add column if not exists print_confirmed_at timestamptz;       -- jeweller checked the 10 cm test line with a ruler
