# Offset Commit Semantics and Poison-Pill Isolation

Enabling `enable.auto.commit=true` commits offsets on a timer regardless of whether the polled batch finished writing to downstream storage, creating silent data loss on crashes.

## Deterministic at-least-once commits

- Disable auto-commit (`enable.auto.commit=false`), process records idempotently (deduping by business key or `(topic, partition, offset)`), and commit the NEXT offset (`record.offset() + 1`) explicitly after side effects succeed.
- Implement `ConsumerRebalanceListener.onPartitionsRevoked` to flush pending work and commit finished offsets synchronously BEFORE surrendering partitions during a rebalance; handle `CommitFailedException` by discarding uncommitted in-memory state instead of blindly retrying.
- For Kafka-to-Kafka streams requiring atomic read-process-write, use transactional producers (`sendOffsetsToTransaction`) with consumers configured at `isolation.level=read_committed`.

## Handling poison-pill messages safely

- Catch deserialization errors and permanent schema validation failures per record, emit the raw bytes + headers + exception metadata to a dedicated Dead Letter Topic (DLT/DLQ), and advance the main partition offset so one malformed event never wedges an entire partition indefinitely.
