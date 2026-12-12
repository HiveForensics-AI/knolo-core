---
name: reentrancy-and-read-only
description: Audit checklist for cross-function, cross-contract, and read-only reentrancy in DeFi protocols.
---

# Reentrancy & Read-Only Reentrancy

## Key Hazards

1. **Read-only reentrancy via stale view functions**: External lending protocols or price oracles reading `pool.get_virtual_price()` or `vault.totalAssets()` during an ETH/ERC-777/ERC-1155 callback observe mid-execution state where balances dropped before LP supply updated.
2. **Cross-function state desynchronization**: A `nonReentrant` guard on `withdraw()` does not protect `transfer()` or `claimRewards()` if they omit `nonReentrant` and read shared accounting variables.
3. **Hook callbacks before state updates**: ERC-721 `safeMint`, ERC-777 `tokensReceived`, and Uniswap/Balancer flash-loan callbacks must execute strictly after Effects (Checks-Effects-Interactions).

## Audit Checks

- Inspect every native ETH `.call{value: ...}` and token callback for state variables updated *after* the external call.
- Confirm view functions consumed by external integrators revert or lock if `ReentrancyGuard` status is `_ENTERED`.
