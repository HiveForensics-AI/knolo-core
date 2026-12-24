---
name: csv-rfc4180-quoting
description: Parse and serialize RFC 4180 CSV fields safely without breaking embedded commas, quotes, or newlines.
---

# RFC 4180 quoting and delimiters

Never split CSV lines with `line.split(',')` or strip quotes with naive regexes.
A single logical record can contain commas, escaped double quotes (`""`), and
embedded CR/LF newlines inside a quoted field.

## Rules

1. Parse CSV with a character-level state machine that tracks `inQuotes`.
2. Inside quotes, treat a doubled quote `""` as one literal `"` character.
3. Outside quotes, reject a stray `"` inside an unquoted field instead of
   silently shifting columns.
4. When serializing, quote any field containing the delimiter, `"`, `\r`, or
   `\n`, and double every embedded `"`.
5. Normalize `\r\n` and `\r` line breaks outside quotes as record separators;
   preserve newlines inside quoted fields.

## Synthetic example

```csv
sku,note
"SKU-01","Packed, then ""double-checked"""
```

Row 2 parses to `["SKU-01", "Packed, then \"double-checked\""]` (2 columns, not 3).

## Verification note

Cite the receipt id.
A receipt is an integrity check. It does not mean a claim is proven.
SATISFIED means the evidence requirements were met.
