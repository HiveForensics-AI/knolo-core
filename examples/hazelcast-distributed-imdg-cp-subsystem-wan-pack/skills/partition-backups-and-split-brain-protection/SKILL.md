---
name: partition-backups-and-split-brain-protection
description: Prevent data loss during rolling restarts and guard against dual-cluster network partitions.
---
# Partition Backup Counts & Split-Brain Protection

## Operational Guidance
- Set backup-count >= 1 on critical IMap structures, use zone-aware partition groups (ZONE_AWARE), and wait for cluster safe-state before rolling the next member.
- Configure split-brain-protection minimum cluster size (quorum = floor(N/2)+1) and explicit merge policies rather than letting partitioned halves silently diverge.
