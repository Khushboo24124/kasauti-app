// Postgres connection (Supabase transaction pooler in production, local Postgres in tests).
// prepare:false is required by the transaction pooler.
import postgres from "postgres";

export type Sql = postgres.Sql<any>;

export function connect(url: string | undefined): Sql {
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres<any>(url, { prepare: false, max: 3, idle_timeout: 5, connect_timeout: 10, types: { bigint: postgres.BigInt } });
}
