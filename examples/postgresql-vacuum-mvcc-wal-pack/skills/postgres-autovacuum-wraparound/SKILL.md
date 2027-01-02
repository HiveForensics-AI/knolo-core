---
name: postgres-autovacuum-wraparound
description: Preventing table bloat and transaction ID FreezeWraparound shutdowns with per-table autovacuum scale factors and cost limits.
---

# PostgreSQL Autovacuum Tuning & FreezeWraparound Protection

## MVCC & Wraparound Invariants
- Override default autovacuum_vacuum_scale_factor (0.2) on high-churn tables to 0.01-0.05 (or a fixed autovacuum_vacuum_threshold) so dead tuples are reclaimed long before bloat degrades index scans.
- Monitor max(age(datfrozenxid)) across all databases and alert well below autovacuum_freeze_max_age to eliminate emergency FreezeWraparound vacuums or read-only safety shutdowns.
- Terminate or bound idle-in-transaction sessions via idle_in_transaction_session_timeout so stale snapshots cannot pin xmin and stall dead-tuple cleanup globally.
