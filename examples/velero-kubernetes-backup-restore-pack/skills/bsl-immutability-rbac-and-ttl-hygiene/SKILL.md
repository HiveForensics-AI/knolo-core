# BackupStorageLocation Immutability, Encryption & TTL Hygiene

## Hardening Backup Targets Against Ransomware
- Back every `BackupStorageLocation` (BSL) with server-side KMS encryption and S3 Object Lock / bucket retention policies; mark disaster-recovery reader BSLs as `accessMode: ReadOnly` on standby clusters so a standby mistake cannot overwrite primary backups.
- Set explicit `--ttl` (e.g. `720h` for daily, `2160h` for monthly) on every `Schedule` and alert on `velero_backup_failure_total` or `velero_backup_partial_failure_total` (`PartiallyFailed` backups silently skip failed PVCs unless monitored).
- Audit Velero's `ClusterRoleBinding` and cloud IAM policy regularly: restrict object-store credentials to the dedicated backup prefix rather than account-wide S3 admin.\n