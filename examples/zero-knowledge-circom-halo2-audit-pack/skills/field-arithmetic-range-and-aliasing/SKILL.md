---
name: field-arithmetic-range-and-aliasing
description: Prevent finite-field overflow, comparator bit-width truncation, and Num2Bits_strict aliasing exploits.
---
# Prime Field Wrap-Around, Bit-Length Aliasing & Range Checks

## Finite-Field Safety
- Explicitly range-check every arithmetic operand before `LessThan(n)` or balance subtraction (`balance - amount`) so an attacker cannot wrap modulo the prime field `p` to forge huge balances.
- Use `Num2Bits_strict` (enforcing `< p`) whenever decomposing field elements into canonical bits to prevent multiple bit representations of the same field element (aliasing).
