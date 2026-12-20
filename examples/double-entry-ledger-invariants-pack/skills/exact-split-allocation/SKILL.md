---
name: exact-split-allocation
description: Conserve every minor unit across invoice splits, platform fees, and revenue shares using BigInt largest-remainder (Hamilton) allocation and ISO-4217 exponents.
license: Apache-2.0
---

# Exact Split Allocation and Penny Conservation

## Core Conservation Invariant

When splitting an integer minor-unit `total >= 0n` across `N` positive integer weights `[w_0, w_1, ..., w_{N-1}]` with `W = sum(w_i) > 0n`, naive per-leg rounding violates conservation (`sum(round(total * w_i / W)) !== total`).

Use exact `BigInt` largest-remainder (Hamilton) allocation:

```text
For each index i:
  numerator_i = total * w_i
  base_i      = numerator_i / W        (exact BigInt floor division)
  remainder_i = numerator_i % W        (exact integer remainder in [0n, W - 1n])

leftover = total - sum(base_i)         (guaranteed 0n <= leftover < BigInt(N))
```

Sort indices by `remainder_i` descending, breaking ties deterministically by index `i` ascending (or canonical recipient ID ascending), and add `1n` to the first `leftover` buckets.

## Mathematical Guarantees

1. **Exact conservation**: `sum(allocated) === total` for every non-negative `total` and every non-empty positive weight vector, with zero float rounding error.
2. **Quota property**: every recipient receives either `floor(total * w_i / W)` or `ceil(total * w_i / W)`.
3. **Deterministic tie-breaking**: equal weights on an indivisible amount (such as splitting `100` cents `1:1:1`) always yield `[34n, 33n, 33n]` identically across every runtime and locale.
4. **Zero-amount handling**: `total === 0n` yields all `0n` shares; omit zero-value legs before posting to a strict positive-leg journal.

## ISO-4217 Minor-Unit Discipline

Never hardcode a factor of `100`. Store and validate the currency minor-unit exponent explicitly:

- **0 decimals**: `JPY`, `KRW`, `VND` (1 major unit = `1` minor unit)
- **2 decimals**: `USD`, `EUR`, `GBP`, `SGD` (1 major unit = `100` minor units)
- **3 decimals**: `KWD`, `BHD`, `OMR` (1 major unit = `1000` minor units)

## Failure Modes Prevented

- **Penny drift on splits**: losing or inventing 1-2 minor units on every marketplace payout or tax split.
- **IEEE-754 precision collapse**: amounts above `Number.MAX_SAFE_INTEGER` or repeating binary fractions (`0.1 + 0.2`) drifting during fee multiplication.
- **Wrong currency scaling**: dividing `VND` or `JPY` by `100` or truncating the third decimal place of `KWD`.
