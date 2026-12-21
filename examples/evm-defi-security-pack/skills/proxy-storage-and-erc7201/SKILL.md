---
name: proxy-storage-and-erc7201
description: Audit UUPS/Transparent proxy storage collisions, initializer safety, ERC-7201 namespaced layouts, and EIP-6780 selfdestruct.
license: Apache-2.0
---

# Proxy Storage Layouts, Initializers, and ERC-7201 Hygiene

## Implementation Initializer and Upgrade Safety

- Every upgradeable implementation contract must invoke `_disableInitializers()` inside its `constructor()` so an attacker cannot initialize the bare implementation and trigger delegatecall or upgrade paths.
- Protect `initialize` / `reinitializer(n)` functions and ensure every inherited parent `__*_init_unchained()` hook is called exactly once.
- In UUPS proxies, verify `_authorizeUpgrade(address)` enforces strict governance/timelock access control and cannot be bypassed via uninitialized ownership.

## Storage Collision and ERC-7201 Namespaced Storage

- For linear-storage upgrades, never reorder, delete, or change the type width of existing state variables; adjust `uint256[N] private __gap` slots identically whenever adding fields to base contracts.
- For ERC-7201 namespaced storage (`@custom:storage-location erc7201:<id>`), verify the slot constant equals `keccak256(abi.encode(uint256(keccak256("<id>")) - 1)) & ~bytes32(uint256(0xff))` and confirm no two modules collide on the same namespace identifier.
- Verify EIP-1967 implementation (`0x360894...bbc`) and admin (`0xb53127...03`) slots do not overlap custom assembly storage.

## Post-Dencun EIP-6780 `selfdestruct` Semantics

Since the Dencun upgrade (EIP-6780), `selfdestruct` only deletes contract bytecode and storage when executed in the same transaction as contract creation; in all other transactions it solely transfers remaining ETH without clearing code. Protocols relying on `selfdestruct` to destroy legacy implementations or reset metamorphic `CREATE2` contracts no longer behave as pre-Dencun assumptions expected.
