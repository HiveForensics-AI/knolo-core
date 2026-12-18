# TransferHook CPI and Reentrancy Checks

## Hazard

Token-2022 mints with the `TransferHook` extension (ExtensionType `14`) invoke an external `program_id` on every token transfer via CPI. Unaudited or mutable transfer hooks can perform unexpected cross-program calls, block liquidations by reverting conditionally, or exhaust transaction compute units.

## Checklist

1. Check `TransferHook.authority` and `TransferHook.program_id`. A non-null `authority` can swap `program_id` after a pool or vault has already listed the mint.
2. Follow checks-effects-interactions before invoking `spl_transfer_hook_interface::onchain::invoke_execute`: update vault shares, debt balances, and locks before any Token-2022 transfer CPI so a malicious hook cannot re-enter stale state.
3. Account for the extra writable/readonly accounts resolved from the `ExtraAccountMetaList` PDA when building Anchor/native instruction contexts; missing hook accounts cause permanent withdrawal DoS.
4. Treat any mint with an unrecognized or upgradeable `TransferHook` program as high risk unless the protocol explicitly allowlists audited hook program IDs.
