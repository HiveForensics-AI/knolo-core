# Graceful Shutdown and Task Lifecycle

## Rule

Do not spawn detached background loops without a shutdown signal and join handle tracking. Uncoordinated process exits drop in-flight writes, corrupt local state, and leak external resources.

## Structured Shutdown Pattern

- Pass a shared `CancellationToken` (from `tokio-util`) to every long-lived service loop.
- Track spawned background tasks in a `TaskTracker` (or retain `JoinHandle`s in a `JoinSet`) so shutdown can wait for completion.
- Close ingress listeners first, cancel background workers, then drain in-flight requests with an explicit hard timeout (`tokio::time::timeout`).

## Review Checklist

1. Both `SIGINT` and `SIGTERM` trigger the same shutdown coordinator.
2. In-flight requests have a bounded drain deadline strictly shorter than the orchestrator kill grace period.
3. Every task spawned inside a request handler is either awaited or aborted on drop (no orphaned loops).
4. Shutdown tests assert that pending work finishes cleanly and exits within the configured timeout.
