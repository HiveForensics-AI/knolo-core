---
name: eip712-signature-malleability
description: Audit checklist for ECDSA ecrecover pitfalls, EIP-712 domain binding, and nonce replay.
---

# EIP-712 & ECDSA Signature Pitfalls

## Key Hazards

1. **Zero-address return from `ecrecover`**: Malformed `(v, r, s)` inputs cause `ecrecover` to return `address(0)`. If `signer == address(0)` is not rejected and a mapping stores `authorized[address(0)] == true` or `owner == address(0)`, signature verification is trivially bypassed.
2. **Signature malleability (`s` > secp256k1n/2)**: If deduplication keys off `keccak256(signature)` instead of `(signer, nonce)` or an `OpenZeppelin ECDSA.recover` check, an attacker can flip `s` to `n - s` and replay the message.
3. **Missing EIP-712 `chainId` or `verifyingContract`**: Hard-fork replay or cross-deployment replay across L2s occurs when `DOMAIN_SEPARATOR` omits `block.chainid` or `address(this)`.

## Audit Checks

- Require `OpenZeppelin ECDSA.recover` (enforces `s <= secp256k1n / 2`, `v in {27, 28}`, and `signer != address(0)`).
- Verify dynamic `DOMAIN_SEPARATOR()` recomputation when `block.chainid != CACHED_CHAIN_ID`.
