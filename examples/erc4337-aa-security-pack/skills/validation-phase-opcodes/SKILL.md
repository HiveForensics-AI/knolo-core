# ERC-7562 Validation Phase Opcodes and Associated Storage Scoping

## Hazard

During `validateUserOp` and `validatePaymasterUserOp`, ERC-4337 bundlers simulate validation off-chain before submitting a bundle on-chain. Any reliance on mutable environment opcodes (`TIMESTAMP`, `NUMBER`, `BLOCKHASH`, `GASPRICE`, `BASEFEE`, `BALANCE`, `COINBASE`, `PREVRANDAO`) or unscoped external storage slots allows an attacker to pass off-chain simulation and revert on-chain, grieving bundler gas and invalidating entire `EntryPoint.handleOps` batches.

## Checklist

1. Never branch or revert on `block.timestamp` inside `validateUserOp` or `validatePaymasterUserOp`. Encode validity windows solely in the packed `ValidationData` return word (`validAfter` bits `208..255`, `validUntil` bits `160..207`) so `EntryPoint` enforces time bounds deterministically (`AA22 expired or not due` / `AA32 paymaster expired or not due`).
2. Restrict validation storage reads and writes to the `sender` account's own storage or associated storage slots (`keccak256(abi.encode(sender, slot))`) of staked entities per ERC-7562 `[STO-021]` and `[STO-031]`.
3. Forbid `CREATE` and unstaked `CREATE2` calls outside the `senderFactory` invocation during `initCode` deployment (`[OP-031]`), and ensure `EXTCODESIZE` / `EXTCODEHASH` never probe contracts without deployed bytecode (`[OP-041]`).
4. Verify that `missingAccountFunds` prefund transfers to `EntryPoint` use bounded gas or direct `payable(msg.sender).call{value: missingAccountFunds}("")` with explicit `onlyEntryPoint` access control so arbitrary callers cannot drain ETH prefunds.
