---
name: tokio-blocking-mutex-isolation
description: Preventing executor starvation by isolating CPU/sync I/O onto spawn_blocking or Rayon and avoiding std::sync::Mutex across await.
---

# Tokio Runtime Worker Isolation, spawn_blocking & Lock Discipline

## Executor Starvation Rules
- Never run synchronous filesystem I/O, heavy compression/hashing (> 100us), or blocking FFI calls directly on Tokio runtime worker threads: offload blocking I/O to tokio::task::spawn_blocking and CPU-bound parallel workloads to a dedicated Rayon pool.
- Prefer short-lived std::sync::Mutex guards that are dropped strictly before any .await; use tokio::sync::Mutex only when a lock genuinely must span asynchronous I/O.
