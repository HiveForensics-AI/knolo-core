---
name: etcd-compaction-defrag-quota
description: Preventing NOSPACE EtcdQuotaAlarm lockouts via auto-compaction, rolling single-member defrag, and safe quota ceilings.
---

# etcd MVCC Compaction, Online Defragmentation & EtcdQuotaAlarm Recovery

## Avoiding NOSPACE Maintenance Mode
- Configure --auto-compaction-retention (e.g., 1h) and monitor db_size_in_use vs quota-backend-bytes (default 2 GiB, typically 6-8 GiB for large clusters).
- Compacting frees logical pages internally but does not shrink the BoltDB file until defrag runs; defragment one follower at a time (leader last) during low traffic because defrag blocks reads/writes on that member.
- If EtcdQuotaAlarm (NOSPACE) fires, compact up to current revision, defragment all members sequentially, and explicitly run etcdctl alarm disarm to restore writes.
