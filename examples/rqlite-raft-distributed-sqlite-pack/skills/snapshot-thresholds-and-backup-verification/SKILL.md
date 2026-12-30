---
name: snapshot-thresholds-and-backup-verification
description: Tune rqlite Raft snapshot intervals and validate hot SQLite backup downloads for disaster recovery.
---
# Raft Log Snapshot Compaction & Hot SQLite Backup Drills

## Operational Guidance
- Tune -raft-snap (log entries before snapshot) and -raft-snap-int so BoltDB/WAL Raft logs compact regularly and newly added followers catch up via compressed SQLite snapshots instead of replaying millions of statements.
- Schedule automated GET /db/backup?compress exports to object storage and run sqlite3 PRAGMA integrity_check on the downloaded artifact to confirm clean point-in-time recoverability.
