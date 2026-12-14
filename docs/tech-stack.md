# Technology choices

| Need | Choice | Why |
|---|---|---|
| Screens | React + Vite | Same look and components as the round-1 Kasauti prototype; fast to build; works on phones and the shop laptop |
| API | Hono on Cloudflare Workers | Runs close to users, free tier, no server to manage; Hono keeps the code portable to Node if needed |
| Database | Supabase Postgres (Mumbai region) | Relational data (customers → deals → loans → stock → gold out) with transactions and foreign keys; data stays in India (DPDP); row-level security per shop; plain Postgres, no lock-in |
| Evidence files | Supabase Storage | Photos, voice notes and videos stored as files, not inside the database |
| Reading photos | Google Gemini (vision) | Reads scale displays, lab reports, BIS CARE screenshots, ID date of birth and old bills, returning exact fields as JSON; every reading is confirmed and locked |
| OTP | WhatsApp Cloud API (Meta) | Customers already use WhatsApp; free test number for the prototype; SMS via a DLT-registered provider later |
| Money and weight maths | Own TypeScript engine with BigInt | Exact paise and milligrams, no floating-point rounding; fully unit-tested |
