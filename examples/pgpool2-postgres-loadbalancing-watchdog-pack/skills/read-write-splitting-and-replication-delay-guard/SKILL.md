---
name: read-write-splitting-and-replication-delay-guard
description: Guard Pgpool-II SELECT load balancing with delay_threshold and write_function_list rules.
---
# Safe Read/Write Splitting & Replication Lag Thresholds

## Operational Guidance
- Set delay_threshold (or delay_threshold_by_time) and disable_load_balance_on_write='transaction' so clients reading immediately after a write never observe stale rows from lagging standbys.
- Register custom PostgreSQL stored procedures that mutate state in write_function_list so Pgpool-II always routes them to the primary node.
