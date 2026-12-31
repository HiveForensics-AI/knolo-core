---
name: postgres-logical-slot-and-wal-monitoring
description: Configure PostgreSQL wal_level=logical and monitor replication slot lag so ElectricSQL never fills pg_wal.
---
# PostgreSQL Logical Replication Slot & pg_wal Guardrails

## Operational Guidance
- Enable wal_level=logical with dedicated least-privilege replication credentials for ElectricSQL and set max_slot_wal_keep_size on PostgreSQL so an extended sync-service outage cannot exhaust primary disk space.
- Monitor pg_replication_slots active state and retained WAL bytes alongside Electric health checks to detect stalled consumers early.
