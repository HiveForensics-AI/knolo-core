---
name: cross-chain-bridge-replay
description: Audit checklist for cross-chain bridge message validation, refund paths, and destination allowlists.
---

# Cross-Chain Bridge Replay & Refund Traps

## Key Hazards

1. **Refund path bypassing destination allowlists**: When a guarded user's outbound withdrawal is rejected on the bridge endpoint, verify that refunding to an internal ledger balance does not bypass transfer restrictions or destination allowlists on subsequent withdrawals.
2. **Domain and chain-ID replay**: Every cross-chain attestation or validator quorum message must bind `sourceChainId`, `destChainId`, `bridgeAddress`, `requestId`, and `nonce`.
3. **Retired deposit address collisions**: Retiring a user's deposit key must invalidate in-flight deposits or prevent routing new deposits to a deregistered key mapping.

## Audit Checks

- Assert `requestId` state transitions are monotonic (`Pending -> Executed | Refunded`), never reversible.
- Check whether `executeFailedWithdraw` or `refundWithdrawRequest` restores funds into a different token representation (`zToken` vs `uAsset`) than what was locked.
