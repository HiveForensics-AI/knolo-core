# InterestBearingConfig, ScaledUiAmount, and MetadataPointer Checks

## Hazard

Several Token-2022 extensions alter how balances are formatted for display without changing raw on-chain integer balances (`amount`). Treating UI-scaled values as raw base units—or pricing raw units with UI-denominated oracle prices—causes silent valuation drift and over-borrowing.

## Checklist

1. **InterestBearingConfig** (ExtensionType `10`): Accrued interest affects `amount_to_ui_amount` display only; on-chain `TokenAccount.amount` never increases automatically. Always compute collateral and swaps strictly in raw base units and verify which unit the price oracle quotes.
2. **ScaledUiAmount** (ExtensionType `21`): A mutable multiplier scales UI representation (for example for stock splits or rebasing displays). Ensure oracle feeds and accounting ledgers agree on raw vs UI-scaled denomination and verify who holds `ScaledUiAmountConfig.authority`.
3. **MetadataPointer** (ExtensionType `18`): Inspect `metadata_address`. A pointer can target either the mint account itself (embedded `TokenMetadata`, ExtensionType `19`) or an external account; never assume token symbol or name uniqueness as an authenticity check—always key protocol configuration by mint pubkey.
