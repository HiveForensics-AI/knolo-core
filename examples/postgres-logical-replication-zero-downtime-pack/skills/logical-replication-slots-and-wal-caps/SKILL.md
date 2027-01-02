---
name: logical-replication-slots-and-wal-caps
description: Prevent inactive logical replication slots from filling primary disk with unrecycled PostgreSQL WAL segments.
---
# Logical Replication Slots, max_slot_wal_keep_size & Lag Alerts

## WAL Retention Guardrails
- Always set `max_slot_wal_keep_size` on primary PostgreSQL instances using logical replication so a stalled subscriber invalidates its slot rather than exhausting root disk and crashing the primary.
- Monitor `pg_replication_slots.active`, `pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)`, and `wal_status` (`reserved`/`extended`/`unreserved`/`lost`) continuously.
- Ensure every replicated table defines an explicit `PRIMARY KEY` or `REPLICA IDENTITY FULL` (only for small low-churn tables) so `UPDATE`/`DELETE` statements replicate without errors.
