---
name: nodejs-event-loop-worker-threads
description: Keeping event-loop delay under budget by offloading CPU/crypto/compression and preventing catastrophic regex backtracking.
---

# Node.js Event Loop Lag Budgets, Worker Threads & ReDoS Prevention

## Protecting Single-Threaded Responsiveness
- Monitor `perf_hooks.monitorEventLoopDelay()` p99 lag and avoid `*Sync` filesystem, compression, or crypto calls on request paths; move heavy CPU transforms to a bounded `worker_threads` pool.
- Bound JSON/body sizes before parsing and audit untrusted-input regular expressions for nested quantifiers (`(a+)+`) to prevent ReDoS stalls.
