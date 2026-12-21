---
name: weird-erc20-and-accounting
description: Audit fee-on-transfer, rebasing, non-standard USDT approvals, missing booleans, and blocklist DoS in DeFi accounting.
license: Apache-2.0
---

# Weird ERC-20 Token Behaviors and Accounting Drift

## Balance-Delta Accounting for Fee-on-Transfer and Rebasing Tokens

- Never credit a user with the nominal `amount` argument passed to `transferFrom`; measure `received = token.balanceOf(address(this)) - balanceBefore` or explicitly reject fee-on-transfer tokens.
- For positive or negative rebasing tokens (`stETH`, `AMPL`), wrap into non-rebasing share wrappers (`wstETH`) or store normalized share balances rather than raw token amounts, otherwise negative rebases create unbacked insolvency and positive rebases leak yield to the last withdrawer.

## Non-Standard Return Values and USDT Approval Reverts

- Always use `SafeERC20.safeTransfer`, `safeTransferFrom`, and `forceApprove` to handle tokens that omit the boolean return value (`USDT`, `BNB`).
- `USDT` reverts if `approve(spender, nonZero)` is called while the current allowance is already non-zero (even `1 wei` leftover dust); reset allowance to `0` first via `forceApprove`.
- Handle zero-amount transfers cleanly (some tokens such as `LEND` revert on `transfer(to, 0)`).

## Blocklist and Pause Denial-of-Service

Tokens with centralized blocklists or global pause switches (`USDC`, `USDT`) can freeze a single recipient address:

- Never execute unbounded push-payout loops (`for` over recipients calling `safeTransfer`) where one blocklisted user reverts the entire liquidation, reward distribution, or settlement batch.
- Use a pull-payment withdrawal pattern so individual frozen accounts cannot DoS healthy users or liquidations.
