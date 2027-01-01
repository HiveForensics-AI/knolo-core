---
name: binlog-pitr-and-automated-restore-drills
description: Replay GTID/position binlogs cleanly to recover right before an accidental DROP or DELETE.
---
# Binlog Point-in-Time Recovery (PITR) & Restore Drills

## Operational Guidance
- Read the exact GTID/binlog coordinates from xtrabackup_binlog_info and replay archived binlogs with mysqlbinlog --stop-datetime or --exclude-gtids.
- Schedule automated restore drills into an ephemeral container and run CHECK TABLE and row-count smoke queries to prove backup recoverability.
