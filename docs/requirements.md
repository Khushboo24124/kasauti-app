# Requirements checklist

Every item the team asked for (team notes, mentor sessions 9 and 12 Dec, field visit 11 Dec, jeweller call 13 Dec).
An item is ticked only when it is built and tested. Anything not possible is left unticked with the reason.

## Jeweller app structure
- [ ] Sections: Customers, Stock records, HUID / non-HUID tracking, Gold out, Settings
- [ ] Same look as the round-1 Kasauti app
- [x] Shop login, sign-up, demo shop
- [x] Settings: today's rates, melting loss, refining, margin, making %, loan-to-value, interest

## Customers
- [ ] Customer list with search
- [ ] Customer profile: name, mobile number, address
- [ ] Aadhaar / PAN photo: date of birth and last 4 digits read from it (full number never stored)
- [ ] ID and old bill: optional in general, mandatory for old gold selling and gold loan
- [ ] Under 18 blocked from selling or pledging, even with a bill
- [ ] Deal and loan history on the profile
- [ ] Two deal sections from the profile: Old gold exchange and Gold loan

## Family co-pilot (optional per deal)
- [ ] Jeweller ticks it and enters the family member's name and WhatsApp number
- [ ] Message 1 to the family member at the first OTP, with the steps so far
- [ ] Message 2 at the final OTP, with test result and calculation
- [ ] Final report shared with the family member
- [ ] Either the customer or the family member can pause the deal or approve the OTP
- [ ] Not ticked: deal runs with the customer only, no step messages, OTPs and final report to the customer

## OTP
- [ ] Jeweller chooses WhatsApp or SMS per deal
- [ ] Sent on WhatsApp when the WhatsApp Cloud API is set up; otherwise shown as a labelled demo OTP
- [ ] SMS sending (needs DLT registration: not possible before the deadline; labelled demo)

## Old gold exchange (sell, or exchange for new jewellery)
- [ ] Rough estimate before testing, labelled unverified
- [ ] Photos of the piece from several angles, each with timestamp, day's rate and estimate
- [ ] Size on the Kasauti QR scale: QR verified first (our scale, this shop, signed, unexpired), then size measured
- [ ] Length, width and height recorded
- [ ] Weight from a photo of the scale display with the piece; no manual entry
- [ ] HUID: BIS CARE screenshot or scan uploaded, details read, compared with today's weight, type and photo
- [ ] Old bill read: original shop, date, claimed karat
- [ ] First OTP before the purity test
- [ ] Purity test starts only after the first OTP; "no test, no gold"
- [ ] Lab case: report scanned, read by OCR, read-only
- [ ] Machine case: photo or video of the machine reading
- [ ] Jeweller's own test: photos throughout (stone, acid, melting) and a voice recording of the judgement; labelled surface-only, about ±2%
- [ ] Piece sent out for testing: before and after weight must match; customer may take it to the lab herself
- [ ] Claim vs test shown side by side; original seller named if purity is lower
- [ ] Calculation itemised: gold value, melting loss, refining, shop margin
- [ ] Exchange: new item at rate + making + 3% GST; balance; rate fixed for the day
- [ ] Payment mode recorded
- [ ] Final OTP, then the calculation is locked and signed
- [ ] Handshake report: printable, WhatsApp link, QR to verify; same record for both sides
- [ ] Melting photos and close
- [ ] Customer refuses: deal stops, piece returned, recorded
- [ ] Evidence view for disputes and police enquiries

## QR measuring scale
- [ ] Printable scale sheet with a unique, signed QR per sheet
- [ ] QR expires (e.g. after 30 days); withdrawn scales rejected
- [ ] Different mark pattern per printed sheet, checked against the QR
- [ ] Tilted or tiny QR in the photo rejected

## Gold loan (girvi)
- [ ] Weight from scale photo, purity test, old bill, ID
- [ ] Photos, video, length, width and height
- [ ] Loan calculation: gold value × loan-to-value, interest per month, term, due date; customer may take less
- [ ] OTPs and family co-pilot as in exchange
- [ ] Pledge slip / report
- [ ] Interest and part payments recorded; interest first, then principal
- [ ] Overdue loans flagged
- [ ] Release: piece weighed and photographed again, must match the pledge, release OTP to the owner
- [ ] Default after notice recorded

## Stock records
- [ ] Buckets: ready jewellery, old gold to melt, melted, pledged (customer's), out of shop, sold
- [ ] Every movement logged in and out with weight, purity and reason
- [ ] Fine-gold totals per bucket
- [ ] Melt check: fine gold paid for vs recovered after melting / refining
- [ ] Hallmarked stock weight; GST collected on exchanges
- [ ] Price exposure: what a ₹X/g move does to stock value

## HUID and non-HUID tracking
- [ ] Hallmarked pieces with BIS details; non-hallmarked pieces with test evidence
- [ ] Count and total weight of each
- [ ] Add a HUID to a piece from a BIS CARE screenshot

## Gold out
- [ ] Send to karigar, hallmarking centre, lab / testing shop, refiner
- [ ] Out: who, purpose, pieces or weight, photos, expected return date
- [ ] Back: weight from photo, compared with out weight and allowed loss
- [ ] Overdue flagged; short return flagged (evidence for FIR or insurance)
- [ ] Hallmarking returns: HUIDs added to the pieces

## Demo and honesty rules
- [ ] Demo readings labelled SIMULATED everywhere
- [ ] Purity never judged from a photo of the piece
- [ ] HUID details marked "read from screenshot, not verified with BIS directly"
