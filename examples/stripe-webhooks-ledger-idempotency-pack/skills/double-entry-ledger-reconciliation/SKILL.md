---
name: double-entry-ledger-reconciliation
description: Record integer minor-unit postings and reconcile Stripe Balance Transactions against internal ledgers.
---
# Double-Entry Financial Ledger & Payout Reconciliation

## Immutable Posting Invariants
- Store all monetary amounts as integer minor units (e.g. cents) paired with ISO-4217 currency codes; never use IEEE-754 floating-point arithmetic for balances or fees.
- Enforce that every journal entry balances to zero (`SUM(debits) == SUM(credits)`) and model refunds/chargebacks as reversing entries rather than updating historical rows.
- Reconcile daily against Stripe `BalanceTransaction` exports, alerting on any unlinked payout fee, dispute hold, or FX settlement drift.
