# Paymaster postOp Penalty Griefing, Deposit Drain, and PaymasterAndData Slicing

## Hazard

In ERC-4337 v0.7, a `Paymaster` sponsors gas from its `EntryPoint` deposit. Misconfigured `postOpGasLimit`, unauthenticated `paymasterAndData` trailers, or state reverts inside `IPaymaster.postOp` allow malicious `sender` accounts to consume maximum `callGasLimit`, force `postOp` failure (`PostOpMode.postOpReverted`), or exploit the 10% unused execution gas penalty charged against the paymaster's deposit.

## Checklist

1. Enforce strict bounds on `callGasLimit` and `postOpGasLimit` inside `validatePaymasterUserOp` (using the `PAYMASTER_VALIDATION_GAS_OFFSET = 20`, `PAYMASTER_POSTOP_GAS_OFFSET = 36`, and `PAYMASTER_DATA_OFFSET = 52` byte offsets of v0.7 `paymasterAndData`) before signing or approving sponsorship.
2. Commit every fee quote, token exchange rate, `maxCost`, `callGasLimit`, and `postOpGasLimit` inside the paymaster's off-chain signature; any mutable trailing bytes after the signature allow users to tamper with oracle prices or append bloated calldata paid by the paymaster.
3. Never rely on ERC-20 `transferFrom` succeeding only inside `postOp` without either escrow pre-collection during `validatePaymasterUserOp` or guaranteed non-revocable allowance checks; a user whose inner `callData` revokes token approval or transfers tokens away leaves the paymaster footing the gas bill when `postOp` reverts.
4. Account for the v0.7 10% `UNUSED_GAS_PENALTY_PERCENT` charged on unused `callGasLimit` and `postOpGasLimit` above `PENALTY_GAS_THRESHOLD` (`40,000` gas), preventing attackers from requesting `5,000,000` `callGasLimit` for a `25,000`-gas no-op to bleed paymaster deposits.
