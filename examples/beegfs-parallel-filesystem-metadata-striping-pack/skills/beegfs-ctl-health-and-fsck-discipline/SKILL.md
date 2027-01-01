---
name: beegfs-ctl-health-and-fsck-discipline
description: Monitor storage pool capacity skew and run safe consistency audits.
---
# beegfs-ctl Diagnostics, Quotas & Offline Consistency

## Operational Guidance
- Poll beegfs-df and beegfs-ctl --listtargets --state regularly to catch offline buddy targets or unbalanced OST utilization before jobs hit ENOSPC.
- Enable storage-pool quotas and run beegfs-fsck --checkfs in read-only mode first before authorizing any repair pass.
