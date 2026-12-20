---
name: multi-currency-fx-clearing
description: Balance multi-currency journal entries independently per currency via explicit FX clearing accounts, exact rational exchange rates, and three-way settlement reconciliation.
license: Apache-2.0
---

# Multi-Currency FX Clearing and Reconciliation

## Never Mix Currencies in a Two-Leg Entry

A naive entry that debits `100.00 USD` and credits `2,540,000 VND` directly cannot satisfy per-currency zero-sum balance (`USD` debits are `10000` with `0` credits; `VND` credits are `2540000` with `0` debits).

Route every cross-currency conversion through dedicated per-currency **FX Clearing / Currency Trading** accounts inside one atomic journal entry containing balanced leg groups for each currency:

```text
Currency USD (balanced: 10000 debit === 10000 credit):
  Debit   cash:usd             10000 USD   ($100.00)
  Credit  fx_clearing:usd      10000 USD   ($100.00)

Currency VND (balanced: 2540000 debit === 2540000 credit):
  Debit   fx_clearing:vnd    2540000 VND
  Credit  payout:vnd         2540000 VND
```

Each currency now maintains its own closed trial balance (`Assets + Expenses === Liabilities + Equity + Revenue`), while the `fx_clearing:*` accounts explicitly record open foreign-exchange exposure until settled.

## Exact Rational FX Conversion

Represent exchange rates as exact positive integer ratios `rateNumerator / rateDenominator` scaled between source minor units and target minor units rather than floating-point decimals. Apply explicit, documented rounding (`half-even` or floor/ceil per contract) using exact `BigInt` division and record any spread or FX gain/loss on a dedicated `revenue:fx_spread` or `expense:fx_loss` account.

## Three-Way Settlement Reconciliation

Production payment ledgers reconcile three independent records per settlement batch:

1. **Internal ledger**: authorized and captured postings in clearing and receivable accounts.
2. **Processor settlement report**: net payout, interchange/processing fees, refunds, and chargebacks reported by the payment gateway.
3. **Bank statement**: actual settled cash movement credited to the operating bank account.

Unmatched items stay explicitly in `asset:settlement_in_transit` or `liability:unreconciled_suspense` until cleared by a balanced reconciliation entry, never hidden by manual balance overrides.

## Failure Modes Prevented

- **Broken trial balance on FX**: mixing two currencies into a single debit/credit pair.
- **Hidden FX exposure**: failing to isolate currency position balances from operating revenue.
- **Silent settlement gaps**: missing processor fees or delayed bank transfers drifting unnoticed from internal books.
