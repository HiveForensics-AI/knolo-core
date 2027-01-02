# Longhorn Snapshot Chains & Incremental S3 Backups

## Operational Rules
- Limit active snapshot chain depth using recurring `snapshot-cleanup` and `system-backup` jobs so long chains of copy-on-write deltas do not degrade IOPS or inflate disk consumption.
- Configure an off-cluster S3 or NFS `backup-target` with lifecycle retention policies and verify backup checksums periodically.
- Run `filesystem-trim` recurring jobs on ext4/xfs volumes that experience heavy churn so freed blocks are reclaimed back to thin-provisioned host disks.
- Never delete backing snapshot files directly on host filesystems; always manage snapshots through Longhorn CRDs or API to preserve chain metadata.

## Verification Checklist
- Inspect recurring job history for green `backup` and `snapshot-cleanup` completions within the last 24 hours.
- Confirm snapshot count per volume stays within the configured retention cap.\n