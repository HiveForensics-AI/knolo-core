---
name: balanced-journal-entries
description: Enforce per-currency zero-sum debits and credits, normal-balance accounting equations, and strict positive BigInt minor-unit legs in double-entry ledgers.
license: Apache-2.0
---

# Balanced Journal Entries and Normal Balances

## Core Invariant

Every committed journal entry must balance independently in each currency it touches:

```text
For every currency C in entry.legs:
  sum(amount for leg in legs(C) where leg.side == 'debit')
    ===
  sum(amount for leg in legs(C) where leg.side == 'credit')
```

Across the entire chart of accounts for any currency `C`, the global trial-balance equation must hold after every committed transaction:

```text
Assets + Expenses === Liabilities + Equity + Revenue
```

## Normal-Balance Sign Discipline

Represent every leg with an explicit `side` (`'debit'` or `'credit'`) and a strictly positive integer minor-unit `amount > 0n` (`BigInt`), never a signed float:

| Account Class | Normal Balance | Debit Effect | Credit Effect |
| --- | --- | --- | --- |
| `asset` | Debit | `+amount` | `-amount` |
| `expense` | Debit | `+amount` | `-amount` |
| `liability` | Credit | `-amount` | `+amount` |
| `equity` | Credit | `-amount` | `+amount` |
| `revenue` | Credit | `-amount` | `+amount` |

## Fail-Closed Posting Guards

1. **Reject non-integer and non-positive leg amounts**: reject `0n`, negative integers, floating-point `number` values, `NaN`, and `Infinity`.
2. **Require at least two legs per currency**: a single-leg journal entry cannot balance and must be rejected before writing.
3. **Reject unknown account IDs and currency mismatches**: every leg must reference an existing account whose fixed currency matches the leg currency.
4. **Compute trial-balance verification from immutable postings**: cached account balances are derived views; periodic trial-balance audits must sum postings directly and assert `sum(assets) + sum(expenses) === sum(liabilities) + sum(equity) + sum(revenue)`.

## Failure Modes Prevented

- **Silent money creation or destruction**: rounding floats or partial writes that leave debits unequal to credits.
- **Negative-amount sign ambiguity**: storing `-500` on a credit leg breaks reporting queries and allows inverted balance checks.
- **Cross-currency leakage**: summing USD minor units against JPY or VND minor units inside one unbalanced leg group.
