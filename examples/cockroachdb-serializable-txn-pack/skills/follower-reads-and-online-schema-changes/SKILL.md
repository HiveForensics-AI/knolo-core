# Follower Reads & Zero-Downtime Schema Migrations

## Scaling Read-Heavy Workloads
- For historical or slightly stale analytics queries, use bounded staleness or `AS OF SYSTEM TIME follower_read_timestamp()` so reads hit local non-leaseholder replicas without cross-region Raft round trips.
- Always run DDL (`ALTER TABLE ADD INDEX`, `ADD COLUMN`) outside explicit multi-statement transactions and monitor `SHOW JOBS` for backfilling progress; avoid dropping columns before all rolling app binaries stop referencing them.\n