# Read-Only Reentrancy & Callback Accounting Hazards

## Hazard

Even when state-mutating functions carry `nonReentrant`, view functions such as `totalAssets()`, `convertToAssets()`, or AMM virtual price getters rarely check the reentrancy lock. During an ETH fallback, ERC-777 `tokensToSend`/`tokensReceived` hook, or ERC-1155 `onERC1155Received` callback, an external lending protocol reading a vault's `convertToAssets()` observes a temporarily inflated or deflated share price and grants under-collateralized loans or unfair liquidations.

## Checklist

1. Audit every external call (`call{value:...}`, `safeTransferFrom` on ERC-721/1155, ERC-777 hooks, flash-loan callbacks, DEX swap hooks) to verify all accounting state (`totalSupply`, `totalAssets`, debt shares, user balances) is finalized *before* handing control to untrusted targets.
2. Identify third-party protocols or downstream oracle adapters that query `convertToAssets()` / `get_virtual_price()` on Curve, Balancer, or ERC-4626 vaults; ensure they invoke a reentrancy-lock check (e.g., Balancer `ensureNotInVaultContext` or Curve `remove_liquidity` lock probe) before pricing collateral.
3. Check cross-function reentrancy between `deposit`, `withdraw`, `claimRewards`, and `transfer`: ensure `nonReentrant` guards *all* functions sharing sensitive state, not just withdrawal paths.
4. Verify gas-griefing resistance on withdrawal loops and reward claims: prefer pull-over-push settlement so a reverting receiver cannot DoS batch processing.
