---
name: gtin-lengths-and-padding
description: Keep GTIN-8, GTIN-12, GTIN-13 and GTIN-14 comparable without breaking the check digit.
---

# gtin-lengths-and-padding

A GTIN identifies a trade item. GTINs have 8, 12, 13 or 14 digits. A
shorter GTIN can be stored in a longer field by padding it with leading
zeros; the padded form still identifies the same item.

## Lengths

| Format  | Digits | Typical use                                             |
| ------- | ------ | ------------------------------------------------------- |
| GTIN-8  | 8      | small packages                                          |
| GTIN-12 | 12     | UPC-A                                                   |
| GTIN-13 | 13     | EAN-13                                                  |
| GTIN-14 | 14     | cases and outer packs, with an indicator digit in front |

## Padding

To compare or store GTINs in one column, pad shorter GTINs with leading
zeros up to 14 digits. Leading zeros do not change the check digit,
because the weights are counted from the right. Removing leading zeros
from a stored GTIN-14 is safe for the check digit for the same reason.
Remove only padding zeros: a GTIN-14 can start with an indicator digit
from 1 to 8 for a grouping of a fixed-measure item (the value does not
name a specific packaging level), or 9 for a variable-measure trade item not scanned at retail point of sale, and
that digit is part of the identifier. Removing too many zeros also breaks the
length, for example `00012345678905` cut to `12345678905` has 11 digits.

Do not pad on the right, and do not drop the check digit before padding.

## Example

`6291041500213` padded to 14 digits is `06291041500213`. Both have check
digit 3.
