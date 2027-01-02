---
name: cassandra-tombstones-partitions
description: Keeping partitions under 100 MB, avoiding null writes/queue antipatterns, and preventing TombstoneScanAbort read failures.
---

# Cassandra Partition Sizing & TombstoneScanAbort Prevention

## Data Model Guardrails
- Bucket time-series partition keys (e.g., `PRIMARY KEY ((tenant_id, day_bucket), ts)`) so no single partition exceeds ~100 MB or 100k rows.
- Never model FIFO queues or frequently deleted rows in Cassandra, and never bind explicit `null` for unset optional columns in `INSERT` (every null generates a tombstone) or reads will hit `tombstone_failure_threshold` (TombstoneScanAbort).
