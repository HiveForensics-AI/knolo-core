# PermanentDelegate, Freeze, and NonTransferable Checks

## Hazard

SPL Token-2022 introduces mint-level authorities that override normal token-holder custody. If a lending market, escrow, or liquidity pool accepts a mint with `PermanentDelegate` (ExtensionType `12`), the delegate can unilaterally transfer or burn tokens directly out of the protocol's PDA vault without the vault's signature.

## Checklist

1. **PermanentDelegate**: Inspect `PermanentDelegate.delegate`. Unless the protocol explicitly models issuer-seizable regulated assets, reject any mint with a non-null `PermanentDelegate` as collateral or LP reserve.
2. **DefaultAccountState**: Check ExtensionType `6`. If `DefaultAccountState::Frozen` is set and `freeze_authority` is active, newly created protocol ATAs start frozen and can trap deposits or halt liquidations.
3. **NonTransferable**: Check ExtensionType `9` (`NonTransferable`). Soulbound tokens cannot be transferred out of an escrow or redistributed on settlement.
4. **MintCloseAuthority**: Check ExtensionType `3`. Closing a mint with zero supply and re-initializing it with different extensions or decimals can invalidate cached protocol metadata if the protocol tracks mints only by pubkey.
