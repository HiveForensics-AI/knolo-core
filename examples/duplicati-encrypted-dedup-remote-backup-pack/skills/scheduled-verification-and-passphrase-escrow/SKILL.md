---
name: scheduled-verification-and-passphrase-escrow
description: Run automated remote volume verification and escrow Duplicati AES-256 encryption passphrases offline.
---
# Remote Volume Verification & Offline Passphrase Escrow

## Operational Guidance
- Set --backup-test-samples or --backup-test-percentage (e.g., 1-5%) and run periodic full duplicati-cli test all checks to verify downloaded remote dblock hashes before relying on a backup for disaster recovery.
- Escrow the AES-256 encryption passphrase and exported job JSON (excluding plaintext credentials if stored separately) in an offline vault so you can restore on a brand-new host via Direct Restore.
