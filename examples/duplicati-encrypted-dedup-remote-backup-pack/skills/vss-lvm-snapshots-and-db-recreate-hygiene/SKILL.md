---
name: vss-lvm-snapshots-and-db-recreate-hygiene
description: Enable filesystem snapshots for consistent live backups and protect Duplicati's local SQLite state from forced kills.
---
# Consistent LVM/VSS Snapshots & Local SQLite Hygiene

## Operational Guidance
- Use --snapshot-policy=Required (LVM on Linux, VSS on Windows) or pre-backup database dump hooks (--run-script-before) so open databases and VM images are never backed up mid-write.
- Wait for active backup or compact jobs to stop cleanly before rebooting the host so the local SQLite block database does not require a multi-hour Recreate from remote dindex files.
