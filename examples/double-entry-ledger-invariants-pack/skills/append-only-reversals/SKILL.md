---
name: append-only-reversals
description: Keep posted ledger entries immutable and correct mistakes exclusively through linked contra reversal entries and compensating adjustment entries.
license: Apache-2.0
---

# Append-Only Reversals and Adjustments

## Core Invariant

Posted journal entries are immutable facts. Never execute `UPDATE` or `DELETE` against committed journal headers or posting lines. Every correction must append new balanced entries that reference the original entry ID:

1. **Full reversal (contra entry)**: create a new journal entry with `reversesEntryId = original.id` where every leg copies the original account, currency, and positive amount with `side` inverted (`debit <-> credit`).
2. **Compensating adjustment**: when the original transaction was partially wrong (for example, wrong fee tier or wrong counterparty account), either post a full reversal followed by the corrected entry, or post a linked adjustment entry for the exact delta.

## Anti-Double-Reversal Guard

Track reversed entry IDs in a unique constraint (`UNIQUE (reverses_entry_id) WHERE reverses_entry_id IS NOT NULL`). A second reversal attempt against the same `original.id` must fail closed rather than creating a net inverted balance.

## Historical Reconstruction and Auditability

- **As-of queries**: because entries are append-only with monotonic sequence numbers and effective timestamps, reconstructing any account balance or trial balance as of sequence `N` is deterministic and reproducible.
- **Zero net effect check**: for any entry `E` and its reversal `R`, the net balance delta across every touched account is `0n`, while both `E` and `R` remain visible in the audit trail.
- **No silent void flags**: marking a row `deleted = true` without a balancing contra posting breaks point-in-time reconciliation against external bank and settlement statements.

## Failure Modes Prevented

- **Disappearing audit history**: mutating posted rows makes prior financial statements unreproducible.
- **Double refunds and inverted balances**: reversing the same settlement entry twice without a uniqueness fence.
- **Broken external reconciliation**: statements exported before a retroactive edit no longer match current queries.
