---
name: sol-token-pinning
description: Check Solana SPL token mint authority and decimals before vault accounting.
---

# Solana Token Pinning

Always verify `mint_authority` and `freeze_authority` against expected custody rules before accepting deposits into a vault.
