---
name: csv-formula-injection-guard
description: Neutralize spreadsheet formula triggers in untrusted CSV cells while keeping plain numbers safe.
---

# Spreadsheet formula injection guard

When a CSV file is opened in Excel, LibreOffice Calc, or Google Sheets, cells
starting with `=`, `+`, `-`, `@`, `\t`, or `\r` may be evaluated as executable
formulas or DDE links. Untrusted text inputs must be neutralized before export.

## Rules

1. Inspect the raw cell string and also trim leading spaces/control characters
   when checking for dangerous formula prefixes.
2. If a non-numeric cell starts with `=`, `+`, `-`, `@`, `\t`, or `\r` (or
   starts with leading whitespace followed by `=`, `+`, `-`, `@`), prefix it
   with a single quote `'` before RFC 4180 quoting.
3. Allow genuine finite negative/positive numeric values matching
   `/^[+-]?\d+(?:\.\d+)?$/` only when the column is declared numeric; otherwise
   neutralize conservatively.
4. Never strip characters silently — prefixing preserves the literal payload for
   auditing while stopping automatic formula execution.
5. Re-run the formula check on exported output files after any transform step.

## Synthetic example

Input cell `=CMD|' /C calc'!A0` becomes `'=CMD|' /C calc'!A0`.
Input cell `  +SUM(A1:A9)` becomes `'  +SUM(A1:A9)`.
Input cell `-42.50` in a declared numeric column stays `-42.50`.

## Verification note

Cite the receipt id.
A receipt is an integrity check. It does not mean a claim is proven.
SATISFIED means the evidence requirements were met.
