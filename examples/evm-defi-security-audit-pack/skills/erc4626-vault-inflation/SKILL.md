---
name: erc4626-vault-inflation
description: Audit checklist for ERC-4626 vault first-depositor inflation attacks and rounding directions.
---

# ERC-4626 Vault Share Inflation & Rounding

## Key Hazards

1. **First-depositor share inflation**: If `totalSupply() == 0` and an attacker deposits `1 wei` then donates `1000e18` underlying directly to the vault, `convertToShares(deposit)` truncates subsequent deposits to `0` shares while transferring their underlying tokens into the attacker's balance.
2. **Incorrect rounding direction**: `deposit` and `withdraw` must round against the user (`Math.Rounding.Floor` on shares minted, `Math.Rounding.Ceil` on shares burned); `mint` and `redeem` must never round in the caller's favor.
3. **Internal accounting vs `balanceOf(address(this))`**: Mixing spot token balance with cached reserve state lets flash donations manipulate `totalAssets()`.

## Audit Checks

- Verify virtual shares/assets offset (`_decimalsOffset()`) or dead initial mint (`1e3` burned to `address(0xdead)`).
- Assert `previewDeposit(x) == 0` reverts or cannot steal deposited assets.
