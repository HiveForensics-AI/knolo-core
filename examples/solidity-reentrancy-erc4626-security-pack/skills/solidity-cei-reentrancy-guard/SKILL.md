---
name: solidity-cei-reentrancy-guard
description: Enforcing Checks-Effects-Interactions, nonReentrant mutexes across state-mutating paths, and view-function reentrancy checks.
---

# Solidity CEI Pattern, Cross-Function Reentrancy & Read-Only Reentrancy

## Reentrancy Containment
- Strictly follow **Checks-Effects-Interactions (CEI)**: update internal balances, debt, and share accounting *before* making external ETH calls, ERC-777/ERC-1155 hooks, or arbitrary router callbacks.
- Guard external price/share-price view functions consumed by lending protocols against read-only reentrancy by checking the lock flag or avoiding state updates after external transfers.
