---
name: reconciliation-row-replay
description: Detect replayed statement rows without discarding distinct transfers.
---

# Reconcile repeated imports without losing payments

Identify a statement row by the source institution, stable account identifier, and bank transaction identifier. Importing the same row again is a no-op if the date, currency, direction, amount and reference still agree. If the identifier matches but one of those facts changed, queue both versions for review; do not silently overwrite the accepted row. When there is no stable identifier, a content fingerprint can identify candidates, but identical-looking transfers still need confirmation.

Synthetic example: two overlapping extracts of account A contain transaction T-11, both debiting EUR 25.00. A second transaction T-12 also debits EUR 25.00 to the same payee on the same day. Count T-11 once and T-12 once: EUR 50.00 total. Do not remove T-12 just because its amount matches. Keep the two extract references in the audit evidence.
