---
name: replication-slot-wal-guardrails
description: Stop idle CDC connectors from filling primary database disks with unconsumed WAL.
---
# PostgreSQL Replication Slot & WAL Bloat Prevention

## Operational Guidance
- Enable Debezium heartbeat.interval.ms with heartbeat.action.query updating a dedicated heartbeat table so LSNs advance even when monitored tables are idle.
- Set PostgreSQL max_slot_wal_keep_size and alert on pg_replication_slots inactive/lagging bytes well before root disk exhaustion.
