---
name: postgres-publication-and-wal-slot-monitoring
description: Scope PostgreSQL publications strictly to synced tables and bound replication slot WAL retention.
---
# Scoped Postgres Publications & Logical Slot WAL Guards

## Operational Guidance
- Create the powersync PostgreSQL publication strictly for tables declared in Sync Rules (not FOR ALL TABLES) with REPLICA IDENTITY FULL only where required, keeping replication overhead minimal.
- Set max_slot_wal_keep_size on PostgreSQL and alert on PowerSync replication lag and storage bucket sync errors.
