---
name: tokio-backpressure-graceful-shutdown
description: Enforcing bounded mpsc channels, Semaphore permits, and TaskTracker + CancellationToken graceful shutdown in Tokio.
---

# Tokio Bounded Channels, Semaphore Concurrency & TaskTracker Shutdown

## Bounded Concurrency & Draining
- Always use bounded tokio::sync::mpsc::channel(cap) and Semaphore::acquire_owned permits instead of unbounded channels or unbounded tokio::spawn loops so slow downstream consumers apply backpressure rather than causing OOM.
- Coordinate graceful shutdown with CancellationToken + TaskTracker (close tracker, cancel token, await tracker.wait() under a deadline) so in-flight requests flush cleanly.
