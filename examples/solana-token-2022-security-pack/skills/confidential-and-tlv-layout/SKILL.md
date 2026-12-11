# Token-2022 TLV Layout and CpiGuard Checks

## Hazard

Legacy SPL Token code often hardcodes exact account lengths (`82` bytes for Mint, `165` bytes for Token Account). Token-2022 appends an `AccountType` byte at offset `165` followed by padded Type-Length-Value (TLV) extension records (`u16` little-endian `ExtensionType`, `u16` little-endian `Length`, followed by payload bytes). Misreading offsets or rejecting accounts larger than 165 bytes breaks Token-2022 compatibility or skips critical extension flags.

## Checklist

1. Verify the account owner is `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` (Token-2022) or `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (legacy SPL Token) before parsing extensions.
2. For Token-2022 Mint accounts longer than 82 bytes, skip zero-padding bytes `82..165`, validate byte `165` equals `AccountType::Mint` (`1`), and parse consecutive `[type: u16le, length: u16le, value: [u8; length]]` TLV entries starting at offset `166` until reaching `ExtensionType::Uninitialized` (`0`) or end of slice.
3. Check `CpiGuard` (ExtensionType `11`) on user token accounts: when enabled, direct owner-signed CPI transfers fail unless routed via an explicit delegate, which can cause unexpected reverts in aggregator routers.
4. Check `ConfidentialTransferMint` (ExtensionType `4`): confidential balances live in encrypted ElGamal ciphertexts rather than the plaintext `amount` field; protocols reading only `amount` ignore pending/available confidential balances.
