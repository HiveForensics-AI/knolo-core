---
name: syncoid-incremental-send-and-zfs-bookmarks
description: Replicate ZFS datasets over SSH with Syncoid --no-sync-snap/--use-hold and ZFS bookmarks for common-snapshot safety.
---
# Syncoid Incremental Replication & Bookmark Resilience

## Operational Guidance
- Use Syncoid with --compress=zstd-fast (or lz4 on 10GbE LANs) and mbuffer sized to link BDP for high-throughput incremental ZFS send/receive without stalling on bursty disk I/O.
- Enable --create-bookmark on tight-capacity primaries so even if local snapshots are pruned early, ZFS retains a tiny bookmark allowing subsequent incremental Syncoid sends instead of forcing a full resend.
