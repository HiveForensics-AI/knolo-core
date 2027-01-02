# ERC-4626 First-Depositor Inflation & Donation Attacks

## Hazard

In naive ERC-4626 vaults where `totalAssets()` reads `asset.balanceOf(address(this))` and `convertToShares` computes `(assets * totalSupply) / totalAssets`, an attacker who deposits `1 wei` for `1 share` and then transfers a large amount of underlying tokens directly to the vault inflates the share price. Subsequent depositors receive `0` shares due to integer division truncation while their deposited assets remain locked in the vault and redeemable by the attacker.

## Checklist

1. Check whether `totalAssets()` uses raw `IERC20(asset).balanceOf(address(this))` rather than internal balance accounting; direct token donations must not be able to skew exchange rates on low-supply vaults.
2. Verify OpenZeppelin-style virtual offset protection (`_decimalsOffset()` adding virtual shares and virtual assets in `_convertToShares` / `_convertToAssets`), or dead-share burn at initialization (`1e3`–`1e6` shares minted to `address(0)` or `0xdead`).
3. Confirm `deposit` reverts when `shares == 0` and `withdraw`/`redeem` revert when `assets == 0` (fail-closed zero-output checks).
4. Inspect vaults accepting fee-on-transfer or rebasing tokens: measure `postBalance - preBalance` around `safeTransferFrom` and reject unsupported rebasing collateral explicitly.
