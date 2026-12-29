---
name: precision-and-fee-accounting
description: Audit checklist for fee-on-transfer tokens, decimal normalization, and dust truncation traps.
---

# Fee-on-Transfer & Decimal Precision Accounting

## Key Hazards

1. **Fee-on-transfer nominal credit**: Crediting `amount` instead of `balanceAfter - balanceBefore` causes insolvency when the transferred token deducts a fee on `transferFrom`.
2. **Decimal scaling mismatch**: Converting between 6-decimal (`USDC`), 8-decimal (`WBTC`), and 18-decimal (`WETH`) internal accounting without checking remainder truncation can let users withdraw `10^12` more or mint free shares on dust inputs (`0` source burned, `>0` shares credited).
3. **Unchecked division before multiplication**: Computing `(amount * rate) / scale` vs `(amount / scale) * rate` creates rounding leaks exploitable across repeated micro-deposits.

## Audit Checks

- Measure actual received delta (`balAfter - balBefore`) around `safeTransferFrom`.
- Verify dust inputs below `10^(18 - tokenDecimals)` revert rather than crediting zero-cost state.
