---
name: batched-backfills-and-lock-timeout-guards
description: Bound pgroll lock_timeout and backfill batch sizes so DDL operations never queue-block live OLTP queries.
---
# Lock-Timeout Protection & Batched Dual-Write Backfills

## Operational Guidance
- Pass explicit --lock-timeout (e.g., 500ms-2s) and tuned --backfill-batch-size / --backfill-batch-delay flags when starting pgroll migrations on busy tables so ACCESS EXCLUSIVE locks never stall production traffic.
- Write idempotent up/down SQL conversion expressions for column type changes or NOT NULL constraints, validating them against a production-sized staging clone first.
