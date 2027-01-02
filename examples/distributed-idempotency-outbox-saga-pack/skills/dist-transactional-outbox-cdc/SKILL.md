---
name: dist-transactional-outbox-cdc
description: Eliminating dual-write inconsistencies with TransactionalOutboxRelay (same DB transaction + CDC/poller) and consumer deduplication.
---

# TransactionalOutboxRelay, Atomic DB+Event Commits & Idempotent Consumers

## Eliminating Dual-Write Races
- Never commit a database transaction and then publish to Kafka/RabbitMQ in application code without an outbox: a crash between the two leaves permanent divergence. Write the domain row and an `outbox_events` row in the **same ACID transaction**, and publish asynchronously via TransactionalOutboxRelay (CDC log tailing or `SELECT ... FOR UPDATE SKIP LOCKED` poller).
- Because outbox delivery is at-least-once, every downstream consumer must be idempotent (unique `event_id` deduplication table or natural unique constraints).
