---
name: incremental-snapshots-and-outbox-pattern
description: Resnapshot huge tables without locking writes and decouple domain events from schemas.
---
# Signal-Driven Incremental Snapshots & Transactional Outbox

## Operational Guidance
- Configure a Debezium signaling table so new tables can be backfilled via incremental chunked snapshots without downtime or long table locks.
- Apply the EventRouter Outbox SMT to publish clean, versioned domain events atomically inside the same database transaction.
