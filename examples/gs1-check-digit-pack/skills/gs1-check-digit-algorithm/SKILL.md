---
name: gs1-check-digit-algorithm
description: Compute and verify the GS1 modulo-10 check digit used by GTIN and SSCC.
---

# gs1-check-digit-algorithm

GTIN-8, GTIN-12, GTIN-13, GTIN-14 and SSCC all end with one check digit.
The check digit is computed from the digits before it with the same
modulo-10 rule.

## Rule

1. Drop the check digit, so only the data digits remain.
2. Starting from the rightmost data digit and moving left, multiply the
   digits alternately by 3 and by 1. The rightmost data digit is always
   multiplied by 3.
3. Add the products.
4. The check digit is the value that brings the sum up to the next
   multiple of 10: `(10 - (sum mod 10)) mod 10`.

## Example

For the data digits `629104150021`:

| Data digit, right to left | 1   | 2   | 0   | 0   | 5   | 1   | 4   | 0   | 1   | 9   | 2   | 6   |
| ------------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Weight                    | 3   | 1   | 3   | 1   | 3   | 1   | 3   | 1   | 3   | 1   | 3   | 1   |
| Product                   | 3   | 2   | 0   | 0   | 15  | 1   | 12  | 0   | 3   | 9   | 6   | 6   |

The products add up to 57, so the check digit is 3 and the full number is
`6291041500213`.

## Check

`check-digit.mjs` in this pack recomputes the check digit of a full
number or of the data digits alone:

```bash
node examples/gs1-check-digit-pack/check-digit.mjs 6291041500213
```
