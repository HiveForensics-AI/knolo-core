---
name: storage-spilling-and-checkpoint-recovery
description: Enable Feldera NVMe storage backend spilling and periodic checkpoints for large stateful SQL pipelines.
---
# NVMe State Spilling & Deterministic Pipeline Checkpoints

## Operational Guidance
- Enable Feldera disk-backed storage (storage: true on local NVMe) for multi-gigabyte working sets so incremental DBSP spines spill cold batches to SSD cleanly instead of hitting container RAM ceilings.
- Schedule periodic pipeline checkpoints to durable storage and configure downstream sinks (Kafka/Postgres/Delta) to consume Feldera Z-set insert/delete changelogs idempotently.
