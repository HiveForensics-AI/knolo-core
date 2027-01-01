---
name: incremental-backups-and-rolling-upgrades
description: Back up distributed tables atomically and upgrade versions without cluster downtime.
---
# Scheduled S3 Incremental BACKUP & Safe Rolling Upgrades

## Operational Guidance
- Use CREATE SCHEDULE FOR BACKUP targeting encrypted S3/GCS with revision history enabled, verifying periodic RESTORE drills into staging.
- Drain nodes gracefully with cockroach node drain during upgrades and wait for underreplicated_ranges == 0 before restarting the next node.
