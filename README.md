# Kasauti

Old gold exchange and gold loans for small jewellers, where every number comes from evidence
(scale photo, QR measuring scale, test report, BIS record) and the customer agrees by OTP.

## Layout
- `apps/web` — React + Vite app (jeweller screens, customer report, family co-pilot page)
- `apps/api` — API on Cloudflare Workers (Hono)
- `docs/` — workflow and technology decisions

## Run locally
```
npm install
cp .env.example apps/api/.dev.vars   # fill in values
npm run dev:api    # http://localhost:8787
npm run dev:web    # http://localhost:5173
```

## Scripts
`npm run build` · `npm run test` · `npm run typecheck`

## Database (Supabase)
Schema files are in `supabase/migrations/`, numbered. Run each new file once in Supabase → SQL Editor.
All tables have Row Level Security on with no public policies: only the API (secret key) reads and writes.
