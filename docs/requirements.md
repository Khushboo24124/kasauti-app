# Requirements checklist

Every item the team asked for (team notes, mentor sessions 9 and 12 Dec, field visit 11 Dec, jeweller call 13 Dec).
An item is ticked only when it is built and tested (API: apps/api/test/e2e, screens: apps/web/e2e-ui.py, demo shop, SIMULATED readings).
Gemini reading, Supabase storage and WhatsApp sending are written but not yet tested with real keys.
Anything not possible is left unticked with the reason.

## Jeweller app structure
- [x] Sections: Customers, Stock records, HUID / non-HUID tracking, Gold out, Settings
- [x] Same look as the round-1 Kasauti app
- [x] Shop login, sign-up, demo shop
- [x] Settings: a buying and selling rate for every karat (24K, 22K, 20K, 18K, 14K), melting loss, refining, margin, making %, loan-to-value, interest

## Customers
- [x] Customer list with search
- [x] Customer profile: name, mobile number, address
- [x] Aadhaar / PAN photo: date of birth and last 4 digits read from it (full number never stored)
- [x] ID (Aadhaar / PAN) mandatory for every deal
- [x] Old bill optional for sale and exchange, kept as its own step per piece
- [ ] Old bill for gold loan: still required, pending the team's decision
- [x] Under 18 blocked from selling or pledging, even with a bill
- [x] Deal and loan history on the profile
- [x] Two deal sections from the profile: Old gold exchange and Gold loan

## Family co-pilot (optional per deal)
- [x] Jeweller ticks it and enters the family member's name and WhatsApp number
- [x] Message 1 to the family member at the consent-to-test OTP, with the steps so far (opens WhatsApp with the message ready; automatic sending needs an approved WhatsApp template)
- [x] Message 2 at the final OTP, with test result and calculation
- [x] Final report shared with the family member
- [x] Either the customer or the family member can pause the deal or approve the OTP
- [x] Not ticked: deal runs with the customer only, no step messages, OTPs and final report to the customer

## OTP
- [x] Jeweller chooses WhatsApp or SMS per deal
- [x] Sent on WhatsApp when the WhatsApp Cloud API is set up; otherwise shown as a labelled demo OTP (real sending not yet tested: needs the team's token and approved template)
- [ ] SMS sending: needs DLT registration, not possible before the deadline. The SMS app opens with the OTP message ready; the OTP is shown as a labelled demo OTP

## Old gold exchange (sell, or exchange for new jewellery)
- [x] Several pieces in one deal (Add jewellery); each piece has its own steps, status and calculation line, then the total
- [x] Rough estimate section removed (team decision)
- [x] Photos of each piece, each with timestamp; the day's karat rates are fixed into the deal
- [x] Size on the Kasauti A4 mat: QRs verified first (our mat, this shop, signed, unexpired, print size checked), then size measured
- [x] Length and width required; height optional
- [x] Measure again replaces the earlier mat photo
- [x] Extra photos from other angles with the mat, for big pieces
- [x] Weight from a photo of the scale display with the piece; no manual entry
- [x] HUID: BIS CARE screenshot or scan uploaded, details read, compared with today's weight, type and photo
- [x] Old bill read: original shop, date, claimed karat
- [x] One step per page, with Back and Next. Order: pieces, old bill and HUID, weight, photos (gold loan only; for old gold sale and exchange the mat photo is the piece photo), size on the mat, OTP to agree to testing, purity check, OTP to accept the result, new jewellery / loan amount and payment, final bill and final OTP, report. Every page shows all pieces of the deal
- [x] Next locks the step; Back shows it locked. A locked step can be changed only after the customer allows it by OTP (every change is recorded and shown on the report). Nothing can change after the final OTP
- [x] OTPs: to test (before the purity check), to accept the result (after it), final (after the bill); to melt only when melting happens
- [x] Weight, photos and the mat come before the consent to test; the purity check starts only after it; "no test, no gold"
- [x] Purity check: shop check, machine or lab, each on its own page, chosen by the jeweller. A piece can be checked more than once; the jeweller picks which result is used for the bill, and every check stays on the report
- [x] Consent to melt: needed before a melted lab sample (RAWA, DHELA) or a melting test; not for gold loans (pledged gold is never melted)
- [x] Lab case: report photo read: lab, address, serial no., date and time, name, sample type, sample weight, purity, karat, fine weight, other metals
- [x] Lab report checks: fine weight = sample weight × purity; name matches the customer; dated after the consent to test; sample not heavier than the piece
- [x] Machine case: photo or video of the machine reading
- [x] Jeweller's own test: photos throughout (stone, acid, melting) and a voice recording of the judgement; labelled surface-only, about ±2%
- [x] Piece sent out for testing: before and after weight must match; customer may take it to the lab herself
- [x] Claim vs test shown side by side; original seller named if purity is lower
- [x] Calculation itemised: gold value, melting loss, refining, shop margin
- [x] Exchange: new item at rate + making + 3% GST; balance; rate fixed for the day
- [x] Payment mode recorded
- [x] Final OTP, then the calculation is locked and signed
- [x] Same photo cannot be uploaded twice
- [x] Any upload can be removed until the final consent (what was read from it is cleared; the removal stays in the timeline); ID photo removable on the profile
- [x] Handshake report: printable, WhatsApp link, QR to verify; same record for both sides
- [x] Melting photos after the sale (gold now the shop's) and close
- [x] Customer refuses: deal stops, piece returned, recorded
- [x] Evidence view for disputes and police enquiries

## Customer app (/me)
- [x] Customer signs in with name, mobile and address; the mobile is checked by OTP (demo OTP shown on screen until WhatsApp is connected; at most 5 OTPs an hour and 5 wrong tries per OTP)
- [x] Separate customer sign-in: it cannot open the shop app, and the shop sign-in cannot open the customer app
- [x] My records: every record from every Kasauti shop for the verified mobile number only; masked number, newest change first; "New" when the shop added or changed something since the customer last looked
- [x] One record: the same signed report as the shop's (photos, weight, size, purity checks, voice notes, calculation, consents, timeline); updates by itself while the deal is going on; new photos and timeline lines marked
- [x] Read-only: the customer can never upload, change or delete anything
- [x] "Something looks wrong": a message to the shop about the whole record or one photo or document; the shop sees it on the deal and replies; both stay in the timeline; the record does not change
- [x] When the shop is waiting for an OTP, the record says which one and warns: give it only at the counter; Kasauti never calls for an OTP
- [x] Shop QR: every shop gets its own QR (Settings, printable). The customer scans it at the counter (in the app or with the phone camera) and sees the deal going on now for their number, plus earlier records at that shop
- [x] Assistant (Gemini) opens from every screen: simple words, Hindi or English, answers from the customer's own records only, says when readings are SIMULATED, never judges the jeweller, no investment advice; when unsure it tells the customer to ask another jeweller, a BIS hallmarking centre or lab, or a family member they trust. At most 40 questions a day

- [x] Customer app in English, Hindi, Kannada and Bengali (choice kept on the phone); the assistant replies in the chosen language. Kannada and Bengali text to be checked by a native speaker. Jeweller screens and the record details are still English
- [x] Assistant mic: speech typed into the box in the chosen language where the browser supports it; elsewhere the voice is recorded (max 30 s) and sent to the assistant
- [x] Customer sign-in page has "I am a jeweller: shop login"

## Jeweller side (16 Dec)
- [x] Leaving a deal and coming back opens the step you were on
- [x] Locked step shows everything saved; an Edit button sends the customer an OTP, and only after it is entered can anything be changed or removed
- [x] Photo buttons open the camera inside the app (phone or laptop); "From gallery" picks a saved photo
- [x] Purity sources (each labelled on the record, receipt and report): lab report (photo read automatically), karat machine (photo + video), BIS hallmark record (purity from the BIS CARE result, weight checked against it), shop check by the jeweller's spoken verdict
- [x] Shop check: the jeweller records a voice note saying the purity; it is read from the voice (never typed); the saved result must be what was said; the recording is part of the record and the customer hears it on their report link; removing the voice note removes that result
- [x] Receipt as an image: on a phone it opens the Share menu (pick WhatsApp); on a laptop it downloads and WhatsApp Web opens. SIMULATED readings printed in a yellow band. Customers can save it from their record too

- [x] Rate settings show today's IBJA benchmark per karat (24K, 22K, 18K, 14K) and how far each selling rate is above or below it, in % and ₹/g. Read from a public IBJA rate page at most every 6 hours, checked for sense, kept with its date; if it cannot be read, no comparison is shown. For comparison only

## Kasauti measuring mat (A4)
- [x] Printable A4 mat: a signed QR in each corner, ruler along the bottom and left side (horizontal and vertical), 10 cm test line
- [x] Printed at exact size; the jeweller checks the 10 cm line with a ruler before the mat is accepted
- [x] All 4 corner QRs used to flatten the photo (tilted phone corrected); a sheet printed at the wrong size is rejected
- [x] Mat expires after 30 days; withdrawn mats and the old single-QR scale rejected
- [x] Fixed: the old scale printed its QR about 3 times too big, so sizes came out about 3 times too small
- [ ] Different mark pattern per printed sheet: not built (needs physical pattern matching)
- [ ] Components of a piece (pendant etc.) and length along a curved chain: dropped by the team

## Gold loan (girvi)
- [x] Several pieces in one loan; weight from scale photo, purity test, old bill, ID for each
- [x] Photos, video, length and width (height optional) per piece
- [x] Loan calculation: gold value × loan-to-value, interest per month, term, due date; customer may take less
- [x] OTPs and family co-pilot as in exchange
- [x] Pledge slip / report
- [x] Interest and part payments recorded; interest first, then principal
- [x] Overdue loans flagged
- [x] Release: every piece weighed and photographed again, must match the pledge, release OTP to the owner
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
