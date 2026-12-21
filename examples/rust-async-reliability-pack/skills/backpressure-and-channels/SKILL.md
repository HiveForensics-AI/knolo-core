# Backpressure and Bounded Channels

## Rule

Default to bounded channels (`tokio::sync::mpsc::channel(capacity)`) instead of `unbounded_channel()`. Unbounded queues hide overload by converting traffic spikes into unbounded heap growth and eventual OOM crashes.

## Sizing and Shedding Patterns

- Size channel capacity from measured latency and memory budgets (for example, `max_inflight_bytes / avg_message_bytes`).
- Use `try_send` with explicit drop/shed metrics when producers must never stall (such as telemetry or heartbeats).
- Use `tokio::sync::Semaphore` to bound concurrent outbound RPCs, database queries, or spawned worker tasks.

## Review Checklist

1. Every `mpsc::channel`, `broadcast::channel`, and `Semaphore` has a documented capacity rationale.
2. Overload triggers a bounded, observable response (HTTP 429, retry-after, or dropped-event counter) instead of silent memory growth.
3. Slow consumer tests verify memory stabilizes while throughput degrades gracefully.
