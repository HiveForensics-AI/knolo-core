---
name: materialized-view-chain-and-null-tables
description: Structure ClickHouse materialized views over Null or Kafka tables without duplicating raw storage or halting ingestion.
---
# ClickHouse Materialized View Triggers, Null Landing Tables & Error Handling

## Trigger-Based MV Architecture
- Remember that ClickHouse `MATERIALIZED VIEW` (`materialized`) fires on each newly inserted block only — it never backfills existing rows unless populated explicitly, and `JOIN`s inside an MV only fire on inserts to the left-hand table.
- Configure `kafka_handle_error_mode = 'stream'` on Kafka Engine tables and route `_error` / `_raw_message` via a secondary MV into a dead-letter MergeTree table so one malformed JSON record never stalls partition consumption.
