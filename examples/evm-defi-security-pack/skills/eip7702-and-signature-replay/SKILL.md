---
name: eip7702-and-signature-replay
description: Audit Pectra EIP-7702 delegated EOA assumptions, EIP-712 domain binding, ERC-1271 replay, and EIP-2612 permit frontrunning.
license: Apache-2.0
---

# EIP-7702 Delegated EOAs and Signature Replay Integrity

## EIP-7702 (Pectra) Breaks Legacy EOA Guards

Under EIP-7702, an Externally Owned Account (EOA) can set a delegation designator (`0xef0100 || implementation`) and execute arbitrary smart-contract code during a transaction:

- `msg.sender == tx.origin` and `extcodesize(caller) == 0` **no longer guarantee** that the caller cannot reenter, execute atomic flash-loan multicalls, or run callback logic.
- Replace EOA-only guards with explicit reentrancy locks, CEI accounting, and economic invariants that hold even when `tx.origin` executes arbitrary contract code.

## EIP-712, ERC-1271, and EIP-2612 Permit Checklist

1. **Zero-Address and Malleability Guards:** Reject `ecrecover == address(0)` and enforce lower-half `s <= secp256k1n / 2` (OpenZeppelin `ECDSA.recover`) to prevent signature malleability.
2. **Dynamic Domain Separator:** Recompute the EIP-712 domain separator when `block.chainid` changes (hard-fork replay protection) and bind `verifyingContract = address(this)`, monotonic per-signer `nonce`, and `deadline`.
3. **ERC-1271 Smart-Wallet Replay:** Bind the target wallet address inside the signed struct hash so a signature valid for one smart wallet owned by signer `S` cannot be replayed against a second smart wallet controlled by `S`.
4. **EIP-2612 Permit Frontrunning DoS:** Wrap `IERC20Permit.permit(...)` in `try/catch` before `safeTransferFrom` so a mempool observer who front-runs the permit call cannot cause the user's outer deposit/swap transaction to revert.
