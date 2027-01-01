---
name: bsl-immutability-and-encryption
description: Protect cluster DR backups against ransomware deletion inside the same cloud account.
---
# Encrypted BackupStorageLocation & Object Lock Immutability

## Operational Guidance
- Store Velero backups in a separate cloud account/bucket with SSE-KMS encryption, Object Lock/WORM retention, and least-privilege write-only credentials from the cluster.
- Pin Velero server and plugin versions together and verify velero backup-location get reports Available continuously.
