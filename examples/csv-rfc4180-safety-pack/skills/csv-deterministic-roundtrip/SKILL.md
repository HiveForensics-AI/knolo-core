---
name: csv-deterministic-roundtrip
description: Validate header uniqueness, primary keys, column counts, and deterministic CSV diffing using synthetic fixtures.
---

# Deterministic CSV round-trip checks

When two CSV exports are compared or merged, column drift and duplicate keys
hide real discrepancies behind matching grand totals.

## Rules

1. Verify every header name is non-empty and unique after trimming BOM and
   checking case-sensitive identity.
2. Verify every data row has the exact same column count as the header row;
   report the 1-based line number for every short or wide row.
3. Detect duplicate primary keys (for example `id` or `sku`) explicitly instead
   of letting a later row overwrite an earlier row in a map.
4. Sort exported reconciliation diffs deterministically by key using code-unit
   order (`a < b ? -1 : a > b ? 1 : 0`), not locale-dependent `localeCompare`.
5. Use synthetic fixtures only when committing examples, tests, or receipts;
   never include real customer records, emails, phone numbers, or tokens.

## Synthetic example

A 3-column header with a 2-column row on line 4 reports `row_width_mismatch`
with `expected: 3, actual: 2, line: 4`.

## Verification note

Cite the receipt id.
A receipt is an integrity check. It does not mean a claim is proven.
SATISFIED means the evidence requirements were met.
