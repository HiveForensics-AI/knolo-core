---
name: fdb-storage-queue-and-backup-dr
description: Protect FoundationDB clusters from ratekeeper stalls by monitoring storage queues, keeping free disk headroom, and testing continuous backups.
---
# Storage Queue Health, Ratekeeper & Continuous Backup

## Cluster Operations
- Monitor `status json` for `worst_queue_bytes_storage_server`, `worst_queue_bytes_log_server`, and `ratekeeper` throttle reasons; treat sustained storage queue growth above 100 MB as an immediate capacity alert.
- Maintain at least 25-30% free disk headroom on storage and transaction log processes so `redwood`/`ssd-2` compaction and team data movement never stall.
- Run `fdbbackup` continuous snapshots with periodic restore drills into an isolated cluster to verify RPO/RTO.
