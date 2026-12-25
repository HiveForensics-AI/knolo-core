---
name: solana-pda-owner-signer-checks
description: Enforcing canonical PDA bumps, explicit account owner/discriminator validation, and duplicate mutable account rejection.
---

# Solana Anchor Signer, Owner, Canonical Bump & Duplicate-Account Checks

## Account Validation Invariants
- Always store and verify the canonical PDA bump (`seeds = [...], bump = state.bump`) and never accept an arbitrary user-supplied bump or unvalidated `AccountInfo` without explicit `owner`, `discriminator`, and `is_signer` checks.
- Reject duplicate mutable account keys (`constraint = from.key() != to.key()`) when transferring balances or updating two accounts of the same type in one instruction to prevent self-credit inflation.
