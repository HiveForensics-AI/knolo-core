---
name: fixed-point-decimal-arithmetic
description: Prevent binary floating-point rounding drift in backtest PnL, commissions, position sizing, and indicator unit tests.
---

# Fixed-Point Decimal Arithmetic for Trading Engines

Binary floating-point (`double` / `float64`) cannot represent `0.1`, `0.01`, or
most exchange tick and lot sizes exactly. Across thousands of fills and partial
executions, tiny representation errors accumulate into broken balance invariants,
spurious dust positions, and flaky unit tests.

## Rules

1. Store prices, quantities, balances, fees, and PnL in a fixed-point or
   base-10 decimal type (`decimal` in C#, `Decimal` in Python, integer ticks or
   arbitrary-precision decimal libraries in JS/TS).
2. Quantize every order price and quantity to the instrument's declared tick
   size and lot step before submission, rounding risk-reducing quantities down
   so fees or rounding never push a cash account negative.
3. Keep intermediate indicator math aware of repeating decimals (for example,
   `2 / (period + 1)` EMA multipliers). In unit tests, compare computed
   oscillator values using an explicit tight tolerance helper rather than raw
   equality when a formula involves repeated multiplication by rounded ratios.
4. Assert exact accounting identities after every backtest:
   `startingBalance + realizedPnl === endingBalance` (when flat and fees are
   included in realized PnL), and verify zero phantom base-asset dust remains
   after closing all positions.

## Verification Checklist

- Confirm cash balances never drift to values like `-1e-12` after full exits.
- Confirm commission rounding matches the venue specification on both maker and
  taker fills.
- Run a round-trip test with zero price movement and verify ending equity equals
  starting equity minus exact expected fees.
