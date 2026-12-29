# Reconciliation decision rules

Short decision rules that sit beside the checklist. Each rule states the
condition, the action, and the evidence to keep. Original text written
for this pack under Apache-2.0. General information only, not tax
advice.

## Rule 1 — GSTR-2B is the claim gate

Condition: an invoice is absent from GSTR-2B for the claim period.
Action: do not claim the ITC in that period, even if the invoice is in
the purchase register and payment is made.
Evidence: pending-list entry with supplier name, GSTIN, invoice number,
and the date the supplier was asked to report it.

## Rule 2 — Lower of the two amounts

Condition: the invoice appears in both the register and GSTR-2B, but
the tax amount differs.
Action: claim the lower amount. Record the difference; claim the
balance only when a corrected supplier report appears in a later
GSTR-2B.
Evidence: mismatch log line showing both amounts and the claimed
amount.

## Rule 3 — Blocked credit beats a match

Condition: the invoice matches exactly but the supply falls in a
Section 17(5) blocked category.
Action: exclude the ITC and record it as a blocked credit, not as a
pending claim.
Evidence: blocked-credit register entry citing the category.

## Rule 4 — 180-day reversal clock

Condition: ITC was claimed and the supplier remains unpaid 180 days
after the invoice date.
Action: reverse the ITC with interest in the return for the period in
which the 180 days expire; reclaim it in the period of payment.
Evidence: ageing report by invoice date, reversal entry, and the
payment proof used for the reclaim.

## Rule 5 — Imports follow the bill of entry

Condition: ITC arises on imported goods.
Action: match to the bill of entry number and date and the IGST paid
at customs; do not wait for GSTR-2B.
Evidence: bill of entry copy and the customs payment challan reference.

## Rule 6 — Reverse charge follows payment

Condition: ITC arises on a reverse-charge purchase.
Action: claim the ITC only after the reverse-charge liability is paid
through the electronic cash ledger.
Evidence: payment challan and the self-invoice or payment voucher for
the supply.

## Rule 7 — Deadline sweep

Condition: the financial year is closing.
Action: sweep every pending-list invoice against the Section 16(4)
last date; escalate supplier follow-up for anything that would expire
unclaimed.
Evidence: deadline report listing each expiring invoice and its
follow-up status.
