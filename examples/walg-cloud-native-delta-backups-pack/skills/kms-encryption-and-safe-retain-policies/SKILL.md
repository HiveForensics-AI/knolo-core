---
name: kms-encryption-and-safe-retain-policies
description: Encrypt WAL-G archives with KMS/Libsodium keys and use retain FULL policies with permanent-backup pins.
---
# KMS/Libsodium Archive Encryption & Safe Retain Policies

## Operational Guidance
- Enable client-side encryption (WALG_LIBSODIUM_KEY or AWS KMS / PGP key) with keys stored outside the S3 bucket so leaked object-storage read credentials cannot expose customer database snapshots.
- Clean old backups exclusively with wal-g delete retain FULL <N> --confirm (marking compliance snapshots --permanent when needed) rather than manually deleting raw S3 prefixes, which breaks delta chains.
