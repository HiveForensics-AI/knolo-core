---
name: solidity-erc4626-inflation-rounding
description: Preventing first-depositor share inflation with VaultInflationOffset virtual shares and vault-favorable rounding directions.
---

# ERC-4626 VaultInflationOffset, Rounding Direction & Fee-on-Transfer Safety

## Vault Accounting Invariants
- Mitigate ERC-4626 first-depositor donation/inflation attacks using virtual shares and assets (`_decimalsOffset()`, VaultInflationOffset) or dead initial shares minted to `address(0)`.
- Always round *in favor of the vault*: `deposit`/`redeem` round down shares/assets returned to the user; `mint`/`withdraw` round up assets/shares required from the user; measure actual balance deltas for fee-on-transfer tokens.
