---
name: end-to-end-acks-and-fallback-dlq
description: Preserve at-least-once delivery semantics across inputs and outputs while isolating poison payloads via fallback DLQs.
---
# End-to-End Delivery Acks, Reject Output & Switch/Fallback DLQ Patterns

## Zero-Data-Loss Routing
- Rely on native end-to-end transaction acks (avoid unpersisted in-memory `buffer` blocks unless loss on crash is acceptable) so Kafka/SQS offsets commit only after the target output acknowledges persistence.
- Route failed messages via a `switch` output (`check: errored()`) or `fallback` output into a DLQ topic/bucket carrying `error()` metadata so one malformed event never wedges a partition consumer.
