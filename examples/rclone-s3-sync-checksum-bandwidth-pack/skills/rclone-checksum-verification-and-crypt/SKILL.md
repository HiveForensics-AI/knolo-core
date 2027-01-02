---
name: rclone-checksum-verification-and-crypt
description: Guarantee bit-exact cloud migrations in rclone using --checksum, post-transfer rclone check, and encrypted crypt remotes.
---
# Integrity Verification & Encryption

## Transfer Verification
- Run `rclone check src: dst: --one-way` (or `--checksum`) after large S3/GCS/R2 migrations to verify hash parity across every transferred object rather than trusting mtime/size alone.
- Use `--fast-list` when syncing buckets with hundreds of thousands of small files to slash `LIST` API costs (trading slightly higher client RAM).
- Protect sensitive off-site archives by layering an `rclone crypt` remote over object storage and backing up the encrypted `rclone.conf` key securely outside the host.
