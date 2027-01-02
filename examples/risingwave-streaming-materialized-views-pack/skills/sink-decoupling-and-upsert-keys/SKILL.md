---
name: sink-decoupling-and-upsert-keys
description: Enable sink_decouple and explicit primary keys so slow downstream databases never block RisingWave checkpoints.
---
# Decoupled Sinks, Primary Keys & Exactly-Once Delivery Guarantees

## Resilient Sink Delivery
- Enable `SET sink_decouple = true` for external sinks (PostgreSQL, ClickHouse, Iceberg, Kafka) so transient target slowdowns buffer cleanly in S3 logstore without stalling upstream checkpoint barriers.
- Specify deterministic `primary_key` columns on `upsert` sinks so retries after network drops converge cleanly without duplicate rows.
