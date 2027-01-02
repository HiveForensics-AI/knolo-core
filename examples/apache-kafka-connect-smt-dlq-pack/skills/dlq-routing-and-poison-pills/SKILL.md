---
name: dlq-routing-and-poison-pills
description: Route malformed sink records to a Kafka Connect DLQ with full diagnostic headers and safe replay controls.
---
# Dead-Letter Queue (DLQ) Headers, Tolerance & Poison-Pill Replay

## Poison-Pill Handling
- Configure `errors.tolerance=all`, `errors.deadletterqueue.topic.name=<connector>.dlq`, and `errors.deadletterqueue.context.headers.enable=true` so deserialization or SMT errors preserve original topic, partition, offset, and exception stack trace.
- Never ignore DLQ growth silently; alert on any `deadletterqueue-produce-requests` increment and validate schema/data fixes in staging before replaying DLQ partitions.
