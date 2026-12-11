# TransferFeeConfig Accounting Checks

## Hazard

Solana SPL Token-2022 mints with the `TransferFeeConfig` extension (ExtensionType `1`) withhold a percentage fee (capped at `maximum_fee`) inside the destination token account on every transfer. Protocols that credit users with the nominal transfer `amount` argument instead of the actual post-fee balance delta become insolvent as withheld fees accumulate.

## Checklist

1. Measure destination account balance strictly before and after `transfer_checked` (or compute `epoch_fee.calculate_fee(amount)` for the current `Clock::get()?.epoch`) and credit only `post_balance - pre_balance`.
2. Inspect both `older_transfer_fee` and `newer_transfer_fee` alongside `newer_transfer_fee.epoch`: an active fee schedule can increase across an epoch boundary without a mint transaction.
3. Verify `withdraw_withheld_authority` and `transfer_fee_config_authority`. If `transfer_fee_config_authority` is mutable, a mint owner can raise `transfer_fee_basis_points` up to `10000` (100%) on future epochs.
4. For vaults and AMMs, ensure fee-on-transfer withdrawals either use `transfer_checked_with_fee` with explicit expected fee or explicitly reject mints carrying `TransferFeeConfig`.
