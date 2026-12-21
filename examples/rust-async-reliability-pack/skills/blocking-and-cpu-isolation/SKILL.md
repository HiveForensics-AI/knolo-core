# Isolating Blocking I/O and CPU Work

## Rule

Never run synchronous filesystem calls, blocking network sockets, compression, or long CPU-bound loops directly on a Tokio runtime worker thread. A single stalled worker degrades tail latency for every concurrent task scheduled on that thread.

## Recommended Isolation

- Offload synchronous I/O and moderate CPU tasks via `tokio::task::spawn_blocking`.
- For heavy, sustained CPU workloads (hashing, video encoding, large JSON parsing), use a dedicated `rayon` pool or bounded worker pool and send results back over a `oneshot` channel.
- Use `tokio::fs` only with caution: it still delegates to the blocking pool under the hood, so cap concurrent file operations with a `Semaphore`.

## Review Checklist

1. No `std::fs`, `std::thread::sleep`, or synchronous SQL drivers execute directly inside `async fn`.
2. Blocking work is bounded so the blocking thread pool cannot be exhausted by untrusted requests.
3. Latency benchmarks verify async health endpoints stay responsive under heavy CPU load.
