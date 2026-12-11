---
name: reconciliation-split-payment
description: Recognize partial settlement from distinct, matched transfers.
---

# Reconcile a split payment

Sum only reviewed allocations in the invoice currency, using integer minor units or exact decimal arithmetic. Credit only distinct statement rows that have been matched to this invoice. If nothing is allocated, the invoice remains open. A confirmed sum below the invoice balance is partial, an exact sum closes it, and an excess goes to review rather than silently being applied to another invoice.

Synthetic example: invoice INV-71 is EUR 125.00, due in full. Transfer P-71 is EUR 50.00 and explicitly references INV-71. Transfer P-72 is EUR 70.00 with the same reference. Both are confirmed as distinct. The allocated total is EUR 120.00; EUR 5.00 remains open. Do not report the invoice as paid.
