---
name: sscc-18
description: Read and check an 18-digit Serial Shipping Container Code.
---

# sscc-18

An SSCC identifies one logistic unit, such as a pallet or a carton, for
its whole life.

## Structure

An SSCC has 18 digits:

| Part                                | Digits | Meaning                                     |
| ----------------------------------- | ------ | ------------------------------------------- |
| Extension digit                     | 1      | chosen by the company that assigns the SSCC |
| Company prefix and serial reference | 16     | together, 16 digits                         |
| Check digit                         | 1      | GS1 modulo-10 check digit                   |

The extension digit is part of the data digits, so it is included in the
weighted sum.

## Check

Use the same rule as for a GTIN: from the rightmost of the 17 data
digits, weights alternate 3, 1, 3, 1. In GS1 barcodes and GS1 element
strings, the SSCC is carried with application identifier `00`, written
`(00)` in human-readable text (EDI formats such as EANCOM carry the
SSCC with their own qualifiers, for example `GIN+BJ`, without `00`).
The `(00)` is not part of the 18 digits and must not be included in the
check.

## Example

`106141411234567897` is a valid SSCC: its first 17 digits give a weighted
sum of 143, so the check digit is 7.
