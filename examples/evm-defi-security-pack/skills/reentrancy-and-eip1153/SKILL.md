---
name: reentrancy-and-eip1153
description: Audit cross-function, cross-contract, read-only reentrancy, and EIP-1153 transient storage lock hygiene.
license: Apache-2.0
---

# Reentrancy Spectrum and EIP-1153 Transient Storage

## Read-Only (View) Reentrancy

Even when state-mutating functions carry a `nonReentrant` modifier, external integrators that price LP tokens or vault shares via `view` functions (`get_virtual_price`, `totalAssets`, `pricePerShare`) can be exploited if a protocol transfers ETH or invokes a callback before updating reserves or `totalSupply`:

- Audit every native ETH `.call{value: ...}("")`, ERC-777 `tokensReceived`, ERC-721 `onERC721Received`, ERC-1155 `onERC1155Received`, and ERC-1363 hook for mid-execution state inconsistency.
- Enforce Checks-Effects-Interactions (CEI) strictly so all accounting state settles prior to any external call, or expose a reentrancy-locked `view` check for downstream pricing consumers.

## EIP-1153 Transient Storage Hazards (`tstore` / `tload`)

Transient storage persists for the entire transaction (not just a single external call frame) and clears only at transaction end:

- Every `tstore(LOCK_SLOT, 1)` guard must reset `tstore(LOCK_SLOT, 0)` on every exit path, including early `return` branches.
- Never assume transient state is clean across sequential sub-calls inside a `multicall`, flash-loan callback, or ERC-4337 `handleOps` user-operation batch.
- For Uniswap v4 Hooks and singleton PoolManager architectures, verify `onlyPoolManager` caller authentication and complete `BalanceDelta` settlement before unlocking.
