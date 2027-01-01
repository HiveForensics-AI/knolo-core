---
name: wiredtiger-cache-and-oplog-sizing
description: Prevent dirty-cache stalls and secondary initial-sync fallbacks.
---
# WiredTiger Cache Pressure & Oplog Window Sizing

## Operational Guidance
- Keep WiredTiger cache at default (~50% of RAM minus 1 GB) and alert when dirty cache approaches 20% eviction_dirty_trigger, which forces application threads into synchronous eviction.
- Configure storage.oplogMinRetentionHours (e.g., 48–72 hours) so a stopped secondary can recover cleanly after weekend maintenance without a full resync.
