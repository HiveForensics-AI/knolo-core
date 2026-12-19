---
name: common-check-digit-mistakes
description: Avoid the mistakes that make a valid GS1 check digit look wrong, or a wrong one look valid.
---

# common-check-digit-mistakes

## Mistakes

- **Counting weights from the left.** The rightmost data digit (just
  before the check digit) is always weighted 3, alternating 3, 1, 3, 1
  from the right. The EAN-13 habit "1, 3, 1, 3 from the left" only works
  with an even number of data digits (12, for a GTIN-13). With 7, 11, 13
  or 17 data digits (GTIN-8, GTIN-12, GTIN-14 and SSCC) it swaps every
  weight: for `106141411234567897` it gives 1 instead of 7, and for
  `036000291452` it gives 8 instead of 2. Always count weights from the
  right.
- **Including the check digit in the sum.** The weights apply only to the
  digits before the check digit.
- **Keeping separators or an application identifier.** Spaces and hyphens
  are not digits; strip them, then check the length. The application
  identifier `(00)` or `(01)` is made of digits, so stripping
  non-digits leaves it in place: the raw barcode data
  `00106141411234567897` still has 20 digits. Remove the application
  identifier by its position, then check the 18 or 14 remaining digits.
- **Accepting the wrong length.** A GTIN has 8, 12, 13 or 14 digits and an
  SSCC has 18. A correct check digit on another length is not a valid
  GTIN or SSCC.
- **Treating the number as a numeric type.** A leading zero disappears in
  a spreadsheet or a JSON number. An 18-digit SSCC is also too large for
  a JavaScript number: `Number('106141411234567897')` is
  `106141411234567900`. Keep identifiers as strings.

## What a valid check digit proves

A matching check digit shows that the digits are consistent with the
rule. It does not show that the identifier was issued, or that it belongs
to a given product or pallet. The same is true of a Knolo receipt: it
checks the integrity of a recorded query, not the truth of a claim.
