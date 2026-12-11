---
name: reconciliation-amount-collision
description: Handle equal-amount invoice candidates when payment references are missing.
---

# Treat an amount collision as unresolved

The same amount can identify several outstanding invoices. Do not allocate a transfer based on amount equality or choose the oldest candidate without an explicit business rule and approved evidence. Search for a remittance reference, payer identity, and currency. If these cannot isolate a candidate, return the transaction and candidate IDs for review without changing the invoices.

Synthetic example: invoices INV-81 and INV-82 are both EUR 85.00 in the same currency. An incoming transfer R-81 is EUR 85.00 and identifies the payer but not an invoice. Both invoices belong to that same payer. Leave R-81 unallocated and list both candidates; do not choose one by date.
