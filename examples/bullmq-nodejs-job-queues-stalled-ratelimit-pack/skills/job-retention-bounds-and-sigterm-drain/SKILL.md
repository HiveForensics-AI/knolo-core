---
name: job-retention-bounds-and-sigterm-drain
description: Keep Redis memory flat and avoid mid-job terminations on deploy.
---
# Bounded Job Retention & Graceful SIGTERM Worker Drain

## Operational Guidance
- Always set removeOnComplete: { count: 1000, age: 86400 } and removeOnFail: { count: 5000 } on BullMQ queues so finished job payloads do not exhaust Redis RAM.
- Call await worker.close() on SIGTERM so active jobs finish cleanly before the container exits.
