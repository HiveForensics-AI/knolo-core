# Counterfactual Account Factory CREATE2 Salt Binding and Initialization Hijack

## Hazard

Smart account addresses are computed deterministically via `CREATE2` before deployment so users can receive assets ahead of their first `UserOperation`. If the factory's `CREATE2` salt or proxy `initCode` omits initial owner keys, threshold parameters, or module setup payloads, an attacker can front-run `deployAccount` directly with the same salt and different initialization arguments—or re-initialize an uninitialized implementation contract.

## Checklist

1. Bind all security-critical initialization parameters (`owners`, `threshold`, `initialValidators`, `hookConfig`) into the `CREATE2` salt (`keccak256(abi.encode(owners, threshold, userSalt))`) or directly into immutable proxy creation bytecode so altering any initializer argument changes the counterfactual address.
2. Call `_disableInitializers()` in the implementation contract constructor so attackers cannot initialize the logic contract directly and invoke `DELEGATECALL` or module hooks from it.
3. Restrict factory deployment entrypoints when stateful hooks or paymaster credits depend on `msg.sender == address(entryPoint.senderCreator())` (v0.7 `SenderCreator` isolation), preventing untrusted contracts from spoofing factory calls mid-execution.
4. Ensure idempotent factory behavior: if `sender.code.length > 0`, `createAccount` must return the existing `sender` address without reverting or re-running initialization hooks.
