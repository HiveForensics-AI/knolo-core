# PackedUserOperation Signature Binding, Nonce Channels, and AA24 Return Discipline

## Hazard

ERC-4337 v0.7 `PackedUserOperation` validation separates signature failure from structural execution revert. Reverting on an invalid signature breaks gas estimation (`eth_estimateUserOperationGas`) where clients supply dummy signatures, while failing to bind `entryPoint` and `block.chainid` into `userOpHash` enables cross-chain and cross-EntryPoint signature replay.

## Checklist

1. Return `SIG_VALIDATION_FAILED` (`1`, packed alongside `validUntil` and `validAfter`) instead of reverting when `ECDSA.tryRecover` or WebAuthn P-256 verification fails on a well-formed signature buffer, so bundler gas estimation with dummy signatures succeeds cleanly.
2. Verify that custom signature schemes sign the canonical `EntryPoint.getUserOpHash(userOp)` (or an EIP-712 digest that commits to `address(entryPoint)`, `block.chainid`, `sender`, `nonce`, `initCode`, `callData`, packed gas limits, `preVerificationGas`, gas fees, and `paymasterAndData`).
3. Reject malleable secp256k1 signatures (`s > secp256k1n / 2`) and zero-address `ecrecover` outputs (`recovered == address(0)`), and guard ERC-1271 smart-contract owners against cross-account replay when one signer owns multiple smart accounts (include `address(this)` in the ERC-1271 sub-digest).
4. Audit 2D `EntryPoint` nonces (`uint192 key` parallel channel + `uint64 seq` sequential counter): administrative actions such as guardian recovery or session-key revocation must invalidate active parallel nonce keys rather than assuming monotonic `nonce == 0` ordering.
