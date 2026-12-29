---
name: csv-type-and-locale-traps
description: Preserve leading zeros, long numeric IDs, ISO-8601 dates, and detect semicolon-delimited locale CSV files.
---

# Spreadsheet type and locale traps

Re-saving a CSV through a spreadsheet UI silently corrupts identifiers and
locale-sensitive fields even when quoting and encoding are valid.

## Rules

1. Treat identifiers (`order_id`, `zip_code`, `tracking_no`, `account_code`) as
   opaque strings so leading zeros such as `"00123"` are never coerced to `123`.
2. Flag numeric strings with 16 or more digits (for example `"123456789012345678"`)
   because IEEE-754 double precision rounds digits beyond 53 bits in spreadsheets.
3. Require ISO-8601 calendar dates (`YYYY-MM-DD`) rather than ambiguous forms
   such as `03/04/2026`.
4. Detect semicolon (`;`) delimiters used by European locales when the header
   row contains no unquoted commas and contains unquoted semicolons; report the
   detected delimiter explicitly before parsing.

## Synthetic example

`"00123"` remains string `"00123"`. `"9007199254740993"` (16 digits, above
`Number.MAX_SAFE_INTEGER`) is flagged as precision-loss risk if parsed as a
number.

## Verification note

Cite the receipt id.
A receipt is an integrity check. It does not mean a claim is proven.
SATISFIED means the evidence requirements were met.
