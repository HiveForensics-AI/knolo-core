---
name: solana-cpi-reload-program-pinning
description: Pinning CPI target Program<T> IDs and calling account.reload() (AnchorPostCpiReload) before reading mutated state.
---

# Solana AnchorPostCpiReload & Arbitrary CPI Program ID Pinning

## Cross-Program Invocation Safety
- Always type CPI targets as `Program<'info, Token>` / `Interface<'info, TokenInterface>` (never untyped `AccountInfo`) so callers cannot substitute a fake program during CPI.
- Call `account.reload()?` (AnchorPostCpiReload) immediately after any CPI that mutates an Anchor-deserialized account (such as `token::transfer` or `mint_to`) before reading its `amount` or `supply`, since Anchor holds a stale in-memory copy from instruction entry.
