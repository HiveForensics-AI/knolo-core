---
name: myloader-fast-restore-and-fk-hygiene
description: Accelerate logical restores safely without overwhelming target redo logs or deadlocking foreign keys.
---
# Fast myloader Parallel Restores & Transaction Tuning

## Operational Guidance
- Tune --queries-per-transaction, --threads, and --overwrite-tables intentionally, and temporarily size innodb_buffer_pool_size and max_binlog_cache_size on the target.
- Omit --enable-binlog on standalone disaster restores (unless replicating downstream) to cut write amplification in half.
