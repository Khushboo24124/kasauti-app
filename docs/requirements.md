# Requirements checklist

Every item the team asked for (team notes, mentor sessions 9 and 12 Dec, field visit 11 Dec, jeweller call 13 Dec).
An item is ticked only when it is built and tested (API: apps/api/test/e2e, screens: apps/web/e2e-ui.py, demo shop, SIMULATED readings).
Gemini reading, Supabase storage and WhatsApp sending are written but not yet tested with real keys.
Anything not possible is left unticked with the reason.

## Jeweller app structure
- [x] Sections: Customers, Stock records, HUID / non-HUID tracking, Gold out, Settings
- [x] Same look as the round-1 Kasauti app
- [x] Shop login, sign-up, demo shop
- [x] Settings: today's rates, melting loss, refining, margin, making %, loan-to-value, interest

## Customers
- [x] Customer list with search
- [x] Customer profile: name, mobile number, address
- [x] Aadhaar / PAN photo: date of birth and last 4 digits read from it (full number never stored)
- [x] ID and old bill: optional in general, mandatory for old gold selling and gold loan
- [x] Under 18 blocked from selling or pledging, even with a bill
- [x] Deal and loan history on the profile
- [x] Two deal sections from the profile: Old gold exchange and Gold loan

## Family co-pilot (optional per deal)
- [x] Jeweller ticks it and enters the family member's name and WhatsApp number
- [x] Message 1 to the family member at the first OTP, with the steps so far (opens WhatsApp with the message ready; automatic sending needs an approved WhatsApp template)
- [x] Message 2 at the final OTP, with test result and calculation
- [x] Final report shared with the family member
- [x] Either the customer or the family member can pause the deal or approve the OTP
- [x] Not ticked: deal runs with the customer only, no step messages, OTPs and final report to the customer

## OTP
- [x] Jeweller chooses WhatsApp or SMS per deal
- [x] Sent on WhatsApp when the WhatsApp Cloud API is set up; otherwise shown as a labelled demo OTP (real sending not yet tested: needs the team's token and approved template)
- [ ] SMS sending: needs DLT registration, not possible before the deadline. The SMS app opens with the OTP message ready; the OTP is shown as a labelled demo OTP

## Old gold exchange (sell, or exchange for new jewellery)
- [x] Rough estimate before testing, labelled unverified
- [x] Photos of the piece from several angles, each with timestamp; the day's rate is fixed into the deal and the estimate is shown beside them
- [x] Size on the Kasauti QR scale: QR verified first (our scale, this shop, signed, unexpired), then size measured
- [x] Length, width and height recorded
- [x] Weight from a photo of the scale display with the piece; no manual entry
- [x] HUID: BIS CARE screenshot or scan uploaded, details read, compared with today's weight, type and photo
- [x] Old bill read: original shop, date, claimed karat
- [x] First OTP before the purity test
- [x] Purity test starts only after the first OTP; "no test, no gold"
- [x] Lab case: report scanned, read by OCR, read-only
- [x] Machine case: photo or video of the machine reading
- [x] Jeweller's own test: photos throughout (stone, acid, melting) and a voice recording of the judgement; labelled surface-only, about ±2%
- [x] Piece sent out for testing: before and after weight must match; customer may take it to the lab herself
- [x] Claim vs test shown side by side; original seller named if purity is lower
- [x] Calculation itemised: gold value, melting loss, refining, shop margin
- [x] Exchange: new item at rate + making + 3% GST; balance; rate fixed for the day
- [x] Payment mode recorded
- [x] Final OTP, then the calculation is locked and signed
- [x] Handshake report: printable, WhatsApp link, QR to verify; same record for both sides
- [x] Melting photos and close
- [x] Customer refuses: deal stops, piece returned, recorded
- [x] Evidence view for disputes and police enquiries

## QR measuring scale
- [x] Printable scale sheet with a unique, signed QR per sheet
- [x] QR expires (e.g. after 30 days); withdrawn scales rejected
- [ ] Different mark pattern per printed sheet, checked against the QR: not built (needs physical pattern matching). The signed QR, 30-day expiry and withdrawal are built
- [x] Tilted or tiny QR in the photo rejected

## Gold loan (girvi)
- [x] Weight from scale photo, purity test, old bill, ID
- [x] Photos, video, length, width and height
- [x] Loan calculation: gold value × loan-to-value, interest per month, term, due date; customer may take less
- [x] OTPs and family co-pilot as in exchange
- [x] Pledge slip / report
- [x] Interest and part payments recorded; interest first, then principal
- [x] Overdue loans flagged
- [x] Release: piece weighed and photographed again, must match the pledge, release OTP to the owner
- [x] Default after notice recorded

## Stock records
- [x] Buckets: ready jewellery, old gold to melt, melted, pledged (customer's), out of shop, sold
- [x] Every movement logged in and out with weight, purity and reason
- [x] Fine-gold totals per bucket
- [x] Melt check: fine gold paid for vs recovered after melting / refining
- [x] Hallmarked stock weight; GST collected on exchanges
- [x] Price exposure: what a ₹X/g move does to stock value

## HUID and non-HUID tracking
- [x] Hallmarked pieces with BIS details; non-hallmarked pieces with test evidence
- [x] Count and total weight of each
- [x] Add a HUID to a piece from a BIS CARE screenshot

## Gold out
- [x] Send to karigar, hallmarking centre, lab / testing shop, refiner
- [x] Out: who, purpose, pieces or weight, photos, expected return date
- [x] Back: weight from photo, compared with out weight and allowed loss
- [x] Overdue flagged; short return flagged (evidence for FIR or insurance)
- [x] Hallmarking returns: HUIDs added to the pieces

## Demo and honesty rules
- [x] Demo readings labelled SIMULATED everywhere
- [x] Purity never judged from a photo of the piece
- [x] HUID details marked "read from screenshot, not verified with BIS directly"
