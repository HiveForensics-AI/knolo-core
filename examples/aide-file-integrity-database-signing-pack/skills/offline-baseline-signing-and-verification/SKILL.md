---
name: offline-baseline-signing-and-verification
description: Protect aide.db from local tampering by verifying detached signatures or comparing against off-host copies.
---
# Detached GPG Baseline Signing & Read-Only Storage

## Operational Guidance
- Store the initialized aide.db.gz and its detached GPG signature on read-only media or pull them over mTLS from a central bastion before running aide --check.
- Never auto-overwrite aide.db.gz after an unreviewed diff; require a logged change ticket or verified package upgrade before promoting aide.db.new.gz.
