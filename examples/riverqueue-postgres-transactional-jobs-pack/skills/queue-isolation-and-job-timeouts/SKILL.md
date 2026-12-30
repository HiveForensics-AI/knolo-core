---
name: queue-isolation-and-job-timeouts
description: Segment River queues by latency/SLA with bounded MaxWorkers, explicit Timeout, and JobSnooze backoff.
---
# SLA Queue Segmentation, Worker Caps & Explicit Job Timeouts

## Operational Guidance
- Separate interactive low-latency queues (emails, auth_hooks) from heavy batch queues (pdf_export, backfill) with distinct MaxWorkers ceilings so bulk jobs never starve latency-sensitive user notifications.
- Set per-worker Timeout() bounds, pass ctx faithfully into every HTTP/SQL call, and return river.JobSnooze(duration) for expected rate-limit backoffs rather than burning MaxAttempts retries.
