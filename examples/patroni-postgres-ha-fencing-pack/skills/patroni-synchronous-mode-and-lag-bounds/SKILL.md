---
name: patroni-synchronous-mode-and-lag-bounds
description: Balance RPO zero against write availability in Patroni using synchronous_mode, maximum_lag_on_failover, and permanent physical/logical slots.
---
# Synchronous Replication & Failover Eligibility Bounds

## Data-Loss Guardrails
- Use `synchronous_mode: true` with `synchronous_node_count: 1` for zero-RPO failovers, and only set `synchronous_mode_strict: true` when blocking writes during a dual-replica outage is preferable to losing transactions.
- Bound `maximum_lag_on_failover` (e.g. `1048576` bytes) so severely lagging standbys are disqualified from automatic promotion.
- Enable `use_slots: true` and configure `max_slot_wal_keep_size` in PostgreSQL so a dead replica's replication slot cannot fill `pg_wal` and crash the primary.
