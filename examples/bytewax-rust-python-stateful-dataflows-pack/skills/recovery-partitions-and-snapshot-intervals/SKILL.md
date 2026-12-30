---
name: recovery-partitions-and-snapshot-intervals
description: Configure Bytewax recovery directories, snapshot_interval, and backup_interval for crash-safe stateful restarts.
---
# Crash-Safe State Recovery Partitions & Snapshot Intervals

## Operational Guidance
- Provision a fixed number of durable recovery partitions (-r /state -s 30) on persistent volumes matching planned maximum scale, because Bytewax recovers distributed operator state cleanly across restarts when partition count stays consistent.
- Keep state objects compact, serializable, and bounded (pruning expired session keys explicitly) so periodic recovery snapshots stay fast and never stall stream processing epochs.
