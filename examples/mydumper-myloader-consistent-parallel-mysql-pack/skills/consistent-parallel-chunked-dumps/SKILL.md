---
name: consistent-parallel-chunked-dumps
description: Export multi-hundred-GB MySQL databases quickly with per-table chunking and minimal lock duration.
---
# Consistent Multi-Threaded Dumps & Chunk Sizing

## Operational Guidance
- Tune --threads, --chunk-filesize (or --rows), and --compress=ZSTD so large InnoDB tables split across worker threads instead of bottlenecking on one core.
- Use --less-locking or --sync-thread-lock-mode appropriately on MySQL 8+ and monitor --long-query-guard to prevent long analytical queries from stalling dumps.
