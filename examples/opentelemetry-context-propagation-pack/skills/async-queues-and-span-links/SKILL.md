# Async Queues, Batch Consumers, and `SpanLink` Semantics

Synchronous RPC calls form clean parent-child trees, whereas message queues, cron jobs, and fan-in batch processors break naive parent-child modeling.

## Producer-consumer context injection

- Inject `traceparent`, `tracestate`, and (only if allowlisted) `baggage` into message headers/attributes at publish time, NOT inside the message payload body where downstream schema parsers might break.
- For 1-to-1 message processing, either create a `CONSUMER` child span under the producer's context or link to the producer context depending on whether queue wait time belongs inside the caller's critical-path trace.
- For N-to-1 batch consumers (pulling 50 Kafka/SQS records from 50 distinct traces into one DB bulk insert), start a NEW root `CONSUMER` span and attach all 50 extracted message contexts as `SpanLinks` (`links: [...]`) — never arbitrarily pick the first message as the sole parent!

## Async runtime context loss

- In Node.js (`AsyncLocalStorage`), Python (`contextvars`), and Go (`context.Context`), verify custom thread pools, worker queues, and timer callbacks explicitly capture and re-enter active context so child spans do not orphan into disconnected root traces.
