---
name: multi-recipient-files-and-backup-streaming
description: Encrypt streaming database backups and configs to versioned age recipient files without fragile GPG keyrings.
---
# Streaming Backup Encryption & Versioned Recipient Files

## Operational Guidance
- Maintain plain-text Git-reviewed recipients.txt files listing public X25519 age1... keys (for backup services plus offline break-glass custodians) and pipe database dumps directly through age -R recipients.txt > dump.sql.zst.age.
- Prefer age public-key encryption over passphrase mode (-p) in automated pipelines so CI jobs never handle interactive scrypt passphrases or weak human passwords.
