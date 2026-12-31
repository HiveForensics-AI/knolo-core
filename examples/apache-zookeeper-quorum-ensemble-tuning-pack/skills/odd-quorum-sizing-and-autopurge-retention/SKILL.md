---
name: odd-quorum-sizing-and-autopurge-retention
description: Run odd 3- or 5-node ensembles with autopurge enabled so old snapshots and transaction logs never fill disks.
---
# Odd Ensemble Quorum Sizing & Automated Snapshot Purge

## Operational Guidance
- Deploy 3 or 5 voting participants across independent availability zones (use Observer nodes for high read fan-out without slowing quorum write commits) and align tickTime, initLimit, and syncLimit to inter-AZ RTT.
- Always configure autopurge.snapRetainCount (e.g., 5) and autopurge.purgeInterval (e.g., 1-6 hours) because ZooKeeper does not delete historical snapshots/txlogs by default.
