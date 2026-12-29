# Vacuum and Autovacuum Tuning

## Hazard

PostgreSQL never reuses space from dead tuples until vacuum marks it free,
and a table that outruns autovacuum bloats, slows, and in the extreme risks
transaction ID wraparound — a forced shutdown scenario. The default
autovacuum triggers are percentage-based, so the largest tables, which need
vacuum most, trigger it latest in absolute terms.

## Checklist

1. Read `n_dead_tup`, `last_autovacuum`, and `autovacuum_count` from
   `pg_stat_user_tables` before changing anything. A table with millions of
   dead tuples and a recent autovacuum timestamp has a throughput problem,
   not a scheduling problem.
2. For large update-heavy tables, set per-table storage parameters instead
   of global ones: `autovacuum_vacuum_scale_factor = 0.02` (or an absolute
   `autovacuum_vacuum_threshold`) so vacuum triggers on a realistic cadence.
3. Watch transaction age: `age(datfrozenxid)` in `pg_database` climbing
   toward two billion is an emergency. Long-running transactions and idle
   replication slots pin the horizon — find them before raising workers.
4. Raise `autovacuum_work_mem` or `maintenance_work_mem` when vacuum itself
   is the bottleneck on wide tables; a vacuum that cannot hold the dead-tuple
   list re-scans the index per batch and never catches up.
5. Never disable autovacuum on a table to "fix" load. If vacuum competes
   with traffic, throttle it with `autovacuum_vacuum_cost_limit` and
   `autovacuum_vacuum_cost_delay` per table during peak hours instead.
