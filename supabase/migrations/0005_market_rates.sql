-- Today's IBJA benchmark rates for every karat, read from a public page, to show jewellers how far their own
-- rates are from the market. Kept with the date IBJA gave them and when Kasauti read them.
alter table ref_rates add column if not exists karats jsonb;      -- {"9990": "1289450", ...} paise per gram
alter table ref_rates add column if not exists rate_label text;   -- e.g. "14 December 2026, closing (PM)"
