---
name: bullmq-lock-duration-and-stalled-recovery
description: Prevent duplicate job execution in BullMQ by isolating CPU-heavy work in sandboxed processors and sizing lockDuration above processing pauses.
---
# BullMQ Stalled-Job Protection & Sandboxed Workers

## Worker Reliability
- Isolate synchronous or CPU-intensive tasks (PDF rendering, image transcoding, large JSON transforms) in `bullmq` sandboxed processor files so event-loop blocking never prevents lock-renewal heartbeats and triggers false stalled-job re-runs.
- Size `lockDuration` comfortably above expected event-loop stalls (default 30s) and set `maxStalledCount` explicitly (e.g. `1` or `2`) so poison-pill jobs that crash workers fail cleanly instead of looping forever.
- Always configure Redis with `maxmemory-policy noeviction` for BullMQ instances—evicting queue metadata keys silently corrupts job state.
