---
name: mysql-innodb-buffer-pool-redo
description: Enforcing acid durability (innodb_flush_log_at_trx_commit=1, sync_binlog=1) and sizing buffer pool + redo capacity.
---

# MySQL InnoDB Buffer Pool, Redo Log Sizing & Crash Durability

## Durability & Memory Sizing
- Keep `innodb_flush_log_at_trx_commit=1` and `sync_binlog=1` on financial/transactional primaries so committed transactions survive OS crashes without primary/replica divergence.
- Size `innodb_buffer_pool_size` to ~65%-75% of dedicated host RAM, use monotonic BIGINT/UUIDv7 primary keys (avoiding random UUIDv4 clustered-index page splits), and size `innodb_redo_log_capacity` for 1+ hour of peak write volume.
