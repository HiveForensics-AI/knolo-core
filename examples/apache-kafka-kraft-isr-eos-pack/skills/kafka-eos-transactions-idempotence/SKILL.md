---
name: kafka-eos-transactions-idempotence
description: Enabling enable.idempotence, transactional.id fencing, and isolation.level=read_committed for Kafka EOS pipelines.
---

# Kafka Idempotent Producers, EOS Transactions & Read-Committed Consumers

## Exactly-Once Processing Rules
- Enable enable.idempotence=true with max.in.flight.requests.per.connection <= 5 so broker sequence numbers prevent duplicate or reordered records on network retries.
- Pair deterministic per-partition transactional.id values with consumer isolation.level=read_committed so zombie producers are fenced via ProducerEpoch increments and aborted records stay invisible.
- Keep transaction.timeout.ms aligned with max.poll.interval.ms to prevent spurious coordinator aborts under GC pauses.
