---
name: solana-close-revival-checked-math
description: Preventing same-tx account revival by zeroing data + writing CLOSED_ACCOUNT_DISCRIMINATOR and using checked_* math.
---

# Solana Revival-Proof Account Closing & Checked Arithmetic

## Account Lifecycle & Overflow Safety
- Close accounts using Anchor's `close = recipient` constraint (which drains lamports, zeroes data, and overwrites the 8-byte discriminator) so a subsequent instruction in the same transaction cannot refund lamports and revive stale state.
- Enable `overflow-checks = true` in `[profile.release]` and use `checked_add`/`checked_mul`/`try_into()` across all lamport and token calculations.
