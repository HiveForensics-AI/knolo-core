# EIP-4626 Mandatory Rounding Direction Invariants

## Hazard

EIP-4626 mandates that every conversion round strictly in favor of the vault so repeated deposit/withdraw cycles cannot extract free value from rounding dust. Reversing rounding on `previewMint`, `previewWithdraw`, `mint`, or `withdraw` lets an attacker repeatedly pull 1 wei more underlying than paid for, draining small-decimal assets (e.g., WBTC 8 decimals, USDC 6 decimals) over batched multicalls.

## Checklist

1. Verify rounding directions across all four entrypoints and previews:
   - `deposit(assets)` / `previewDeposit(assets)` -> round shares **DOWN** (`Math.Rounding.Floor`).
   - `mint(shares)` / `previewMint(shares)` -> round required assets **UP** (`Math.Rounding.Ceil`).
   - `withdraw(assets)` / `previewWithdraw(assets)` -> round burned shares **UP** (`Math.Rounding.Ceil`).
   - `redeem(shares)` / `previewRedeem(shares)` -> round returned assets **DOWN** (`Math.Rounding.Floor`).
2. Confirm `maxDeposit`, `maxMint`, `maxWithdraw`, and `maxRedeem` never revert and never return a value that subsequently causes `deposit`/`withdraw` to exceed vault caps or available liquid assets.
3. Check fee deductions on withdrawal/redemption: fees charged on top of requested assets must round **UP** and must match between `previewWithdraw` and `withdraw` (slippage/accounting parity).
4. Write Foundry invariant tests asserting `previewRedeem(previewDeposit(x)) <= x` and `previewWithdraw(previewRedeem(s)) >= s` across fuzz ranges from `1` wei to `type(uint128).max`.
