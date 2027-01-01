---
name: xdcr-filtering-and-cbbackupmgr-dr
description: Replicate selectively across data centers over TLS and automate verifiable backups.
---
# XDCR Cross-Region Sync & cbbackupmgr Incremental Backups

## Operational Guidance
- Configure XDCR with TLS encryption, expression-based filtering where appropriate, and alert on changes_left replication queue spikes.
- Use cbbackupmgr config/backup/merge on a dedicated backup host synced to object storage and validate restores with cbbackupmgr info and staging drills.
