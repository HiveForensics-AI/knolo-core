---
name: csv-utf8-bom-and-encoding
description: Handle UTF-8 BOM stripping and strict UTF-8 decoding before matching CSV column headers.
---

# UTF-8 BOM and strict encoding

Spreadsheet tools frequently emit a leading UTF-8 Byte Order Mark
(`0xEF 0xBB 0xBF`, JavaScript `\uFEFF`). If left attached, the first header
becomes `"\uFEFForder_id"` and exact lookups for `"order_id"` fail silently.

## Rules

1. Decode raw bytes with `new TextDecoder('utf-8', { fatal: true })` so invalid
   byte sequences fail fast instead of turning into `U+FFFD` replacement chars.
2. Strip a single leading `\uFEFF` before parsing the header row; do not strip
   `\uFEFF` from interior data cells blindly.
3. Only emit a leading BOM when the caller explicitly requests Excel-compatible
   UTF-8-SIG output. Default machine-readable CSV outputs should omit BOM.
4. Verify decoded header names byte-for-byte against the expected schema before
   merging or reconciling two CSV files.

## Synthetic example

Input bytes beginning with `EF BB BF 6F 72 64 65 72 5F 69 64` decode to
`"\uFEFForder_id"`. Stripping the single leading BOM yields `"order_id"`.

## Verification note

Cite the receipt id.
A receipt is an integrity check. It does not mean a claim is proven.
SATISFIED means the evidence requirements were met.
