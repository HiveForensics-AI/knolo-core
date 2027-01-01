---
name: pool-retention-and-accurate-backups
description: Reclaim disk volume space predictably and track renamed/deleted files accurately.
---
# Pool Volume Recycling & Accurate Incremental Backups

## Operational Guidance
- Enable Accurate = yes on incremental FileSets so files moved or deleted between runs are faithfully reflected on bare-metal restores.
- Set Maximum Volume Bytes, Maximum Volumes, Volume Retention, and AutoPrune/Recycle = yes explicitly on File storage pools so backup disks never fill to 100%.
