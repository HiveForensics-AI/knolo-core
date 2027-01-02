# Debezium Replication Slot Hygiene & WAL Retention Safety

## Operational Rules
- Configure `heartbeat.interval.ms` and `heartbeat.action.query` on low-traffic PostgreSQL databases so the logical replication slot's `confirmed_flush_lsn` advances even when monitored tables are idle, preventing unbounded WAL disk exhaustion.
- Set `max_slot_wal_keep_size` on PostgreSQL servers so a stalled or abandoned Debezium connector cannot fill the primary database disk and take production writes offline.
- Restrict `publication.autocreate.mode = filtered` with an explicit `table.include.list` so Debezium captures only approved tables instead of every table in the database.
- Monitor `pg_replication_slots` lag bytes and alert before retained WAL reaches 30 percent of the database volume headroom.

## Verification Checklist
- Confirm `SELECT slot_name, active, pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn) FROM pg_replication_slots` shows active slots with bounded lag.
- Verify `heartbeat.action.query` updates advance `confirmed_flush_lsn` during quiet windows.\n