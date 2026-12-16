# Kasauti

**The touchstone tests the gold. Kasauti tests the deal.**

Kasauti is a two-way trust record for old gold sale, old gold exchange and gold loans at jewellery shops.
Every number comes from evidence (a photo of the scale, the Kasauti mat, a test report, a BIS hallmark record or the jeweller's spoken verdict), the customer agrees by OTP at every step, and the final record is sealed so no one can change it.

Built on two words: **Trust** and **Transparency**.

Team **anvortex**: Khushboo Sharma, Payal Soni, Aditi Sinha, Surbhi Kumari
GAVS Tech4Bharat · PS 2.1 Jeweltech

**Live:** https://kasauti-app.kasauti-c.workers.dev
- Jeweller interface: open the link, or "Try the demo shop"
- Customer interface: https://kasauti-app.kasauti-c.workers.dev/me

> **Simulated data.** The demo shop has buttons marked **Demo: SIMULATED**. They use sample readings instead of real photos, and every such reading is labelled SIMULATED on the screen, the report and the receipt. It is never shown as a real result.

---

## The problem

When old gold is sold or exchanged, the customer cannot see inside the test: the purity, the weight, the wastage, the rate. An honest jeweller has no way to prove he was fair. Nothing is recorded, so it ends in argument and lost trust.

## What Kasauti does

One web app (works in any phone or laptop browser, nothing to install) with two interfaces.

### Jeweller interface: one step per page
1. **Pieces** in the deal (several pieces per deal)
2. **Old bill and HUID**: the proof of the old purchase, read by AI from the photos (bill, BIS CARE screenshot)
3. **Weight**: read from a photo of the scale display; nobody types it
4. **Size on the Kasauti mat**: true size in mm from a photo (gold loans also take photos and a video)
5. **OTP: customer agrees to testing**
6. **Purity**, four options, each on its own page:
   - **Lab report**: photo of the report, every field read and checked
   - **Karat machine**: photo of the result and a video
   - **Hallmark record**: purity from the BIS CARE result, weight checked against it
   - **Shop check**: the jeweller **speaks his verdict** ("22 carat, 91.6 percent"); the purity is taken from his voice and the recording is shared with the customer
   - Several checks can be kept; the jeweller picks the one used for the bill. Melting needs a separate melt OTP.
7. **OTP: customer accepts the result**
8. **New jewellery / loan amount and payment**
9. **Final bill and final OTP**: exact calculation, every deduction shown; the record is signed and sealed
10. **Report**: receipt image to WhatsApp, link to the full record; gold loan release with weight re-check

**Next locks a step.** Changing a locked step needs the customer's OTP (**Edit** button); every change stays on the record.

### Customer interface
- Sign in with name, mobile and address, verified by OTP
- **Scan the shop's QR at the counter** and watch the deal live as the jeweller records it
- **My records**: every deal from every Kasauti shop for that mobile number, view only
- **Something looks wrong**: message the shop on any record or photo; the reply stays on record
- **AI assistant** in English, Hindi, Kannada and Bengali, by text or voice; explains the customer's own bill and, when unsure, tells them to ask another jeweller or someone they trust

### Also
- **Family co-pilot**: a trusted family member watches the deal live and can pause it; the OTP still goes only to the customer
- **IBJA comparison**: rate settings show today's IBJA benchmark per karat and how far the shop's selling rate is above or below it
- **Kasauti mat**: printed A4 sheet with 4 signed QR codes unique to the shop; perspective correction gives true size whatever the camera distance; the mat cannot be faked or copied
- Gold loans, stock of old gold, melting record, HUID tracking, gold out

## Tech stack (and why)

| Part | Used | Why |
|---|---|---|
| Frontend | React 19 + TypeScript, Vite 7 | One mobile-first web app, no install for jeweller or customer |
| Backend | Hono 4 on Cloudflare Workers | Fast across India, no servers to manage, low cost |
| Database | Supabase PostgreSQL + private Storage | Reliable records; Row Level Security on every table; only the server reads and writes |
| AI | Google Gemini (vision and audio, JSON output) | Reads scale, bills, BIS CARE, lab reports and the spoken verdict; runs the assistant; backup models when busy |
| Exact maths | BigInt (paise, milligrams, basis points) | Bills exact to the paisa, no rounding disputes |
| Integrity | HMAC-SHA256 signed records, hashed rate-limited OTPs | Sealed after the final OTP |
| Mat | `qrcode`, `jsQR`, homography | True size in mm from any photo |
| Tests | Vitest, Playwright, Python API flow | Calculation, API and full screen walk-throughs |

**Data:** no model was trained. IBJA benchmark rates are read from a public IBJA rate page; hallmark data comes from BIS CARE screenshots; demo readings are labelled SIMULATED.

## Project layout

```
apps/web     React app: jeweller screens (features/deals ...), customer interface (features/me), report
apps/api     Hono API: routes/, domain/ (exact gold maths, evidence rules), services/ (Gemini, OTP, storage, IBJA)
supabase/    migrations/ 0001-0005 (schema)
docs/        requirements.md, calculations.md, tech-stack.md
```

## Run locally

```
npm install
cp .env.example apps/api/.dev.vars   # fill in your own values
npm run dev:api    # http://localhost:8787
npm run dev:web    # http://localhost:5173
```

`.dev.vars` needs: `DATABASE_URL` (Supabase transaction pooler), `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SIGNING_SECRET` (long random text), `GEMINI_API_KEY`. WhatsApp keys are optional; without them the OTP is shown on screen and labelled as a demo OTP.

## Database

Run the files in `supabase/migrations/` in order in Supabase → SQL Editor, and create a private storage bucket named `evidence` (0001 does this).
Migrations 0004 and 0005 are also applied automatically by the API on start if missing.

## Deploy (Cloudflare)

```
npx wrangler login
cd apps/api
npx wrangler secret put DATABASE_URL --env production
npx wrangler secret put SUPABASE_URL --env production
npx wrangler secret put SUPABASE_SECRET_KEY --env production
npx wrangler secret put SIGNING_SECRET --env production
npx wrangler secret put GEMINI_API_KEY --env production
cd ../..
npm run deploy
```

## Tests

```
npm run typecheck
npm run test                              # calculation, Gemini fallback, IBJA reader
python3 apps/api/test/e2e/flow.py         # full deal flow against a running API
python3 apps/api/test/e2e/customer_app.py # customer interface
python3 apps/web/e2e-ui.py                # screen walk-through (Playwright)
```

## Limits today

- WhatsApp OTP is not connected yet: the demo OTP is shown on screen and labelled.
- The Gemini free tier has a small daily limit; turn on billing for steady use.
- Kannada and Bengali text should be checked by native speakers.
- The IBJA rate comes from a public page with no data licence; an official feed is needed for real use.

## Next

Mats in several sizes (ring to heavy necklace), single-use mats, AI-guided camera angles in a mobile app, payment-received OTP, the same handshake for karigars (gold given out to craftsmen and returned), and lenders relying on the same verified record for gold loans.
