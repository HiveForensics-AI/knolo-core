---
name: erc4626-rounding-and-inflation
description: Audit ERC-4626 vault directional rounding invariants, first-depositor donation inflation, and virtual share offsets.
license: Apache-2.0
---

# ERC-4626 Rounding Direction and First-Depositor Inflation

## Rounding Direction Invariant

Every share-to-asset and asset-to-share conversion in an ERC-4626 vault must round against the caller and in favor of existing pool shareholders:

- `deposit(assets)` -> `previewDeposit` rounds shares minted **DOWN** (`Math.Rounding.Floor`).
- `mint(shares)` -> `previewMint` rounds assets pulled **UP** (`Math.Rounding.Ceil`).
- `withdraw(assets)` -> `previewWithdraw` rounds shares burned **UP** (`Math.Rounding.Ceil`).
- `redeem(shares)` -> `previewRedeem` rounds assets returned **DOWN** (`Math.Rounding.Floor`).

Check `convertToShares` and `convertToAssets` callers carefully: borrowing `convertToShares` (floor) inside `withdraw` lets an attacker withdraw dust assets while burning `0` shares.

## First-Depositor and Re-Emptied Vault Donation Attack

When `totalAssets()` reads raw `asset.balanceOf(address(this))` without virtual shares or internal balance accounting:

1. Attacker deposits `1 wei` to receive `1 wei` share on an empty (or re-emptied) vault.
2. Attacker transfers a large donation directly to the vault, inflating `exchangeRate = totalAssets / totalSupply`.
3. Victim's subsequent `deposit(X)` where `X < donation` truncates `previewDeposit(X)` to `0` shares; attacker redeems `1 wei` share and captures victim's assets.

## Required Mitigations

- Use OpenZeppelin `ERC4626._decimalsOffset()` (virtual shares and assets) OR permanently burn dead shares on deployment AND reject `0`-share deposits / `0`-asset redemptions.
- Track managed principal via internal accounting rather than raw `balanceOf(address(this))` wherever external donations are not part of yield distribution.
- Always multiply before dividing using full-precision `mulDiv(a, b, denom, rounding)` instead of intermediate integer truncation.
