---
name: galera-cluster-replication-and-backups
description: Operate 3-node Manticore replication clusters safely and run non-blocking manticore-backup snapshots.
---
# 3-Node Replication Clusters & Online manticore-backup Drills

## Operational Guidance
- Run 3 Manticore nodes in replication clusters across separate failure domains with explicit cluster:<table_name> writes, monitoring SHOW STATUS LIKE 'cluster_%' for flow-control pauses or split-brain states.
- Use manticore-backup (which locks and copies table files cleanly without blocking reads) to ship consistent backups off-host and verify restores periodically.
