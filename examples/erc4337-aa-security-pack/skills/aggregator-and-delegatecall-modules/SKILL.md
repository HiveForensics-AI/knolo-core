# Signature Aggregators and ERC-7579 / ERC-6900 Modular DELEGATECALL Isolation

## Hazard

Modular smart accounts (ERC-7579 and ERC-6900) execute validators, executors, hooks, and fallback handlers against shared account storage. An unconstrained `DELEGATECALL` executor, unvalidated `installModule` hook, or untrusted `IAggregator` returned in `ValidationData` can overwrite the account's EntryPoint pointer, owner slots, or ERC-1967 implementation slot (`0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc`).

## Checklist

1. Audit `ValidationData` authorizer return values (`address(uint160(validationData))`): `0` means valid signature, `1` means `SIG_VALIDATION_FAILED`, and any other 20-byte value delegates verification to `IAggregator.validateSignatures`! Never cast a boolean or arbitrary error code into the low 160 bits of `ValidationData`.
2. Namespace all modular account storage using ERC-7201 diamond/namespaced slots and forbid untrusted executor or fallback modules from executing `DELEGATECALL`; execute third-party session-key targets strictly via `CALL` with explicit target, selector, and ETH value policies.
3. Guard `installModule` and `uninstallModule` behind `onlyEntryPointOrSelf` and prevent hook bypass via batch self-calls (`executeBatch` calling `uninstallModule(securityHook)` followed by a privileged transfer in the same `UserOperation`).
4. Verify fallback selector routing in ERC-7579 accounts so synthetic `_msgSender()` appendage (ERC-2771 style `callData || msg.sender`) cannot be spoofed by external callers appending 20 attacker-chosen bytes to direct fallback calls.
