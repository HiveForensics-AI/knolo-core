---
name: graceful-shutdown-and-cron-idempotency
description: Align shutdown_timeout with container SIGTERM grace periods and keep GoodJob cron tasks idempotent.
---
# Graceful Worker Shutdown & Idempotent Cron Schedules

## Operational Guidance
- Set GOOD_JOB_SHUTDOWN_TIMEOUT slightly below Kubernetes terminationGracePeriodSeconds so in-flight jobs finish and unlock cleanly instead of leaving orphaned execution records.
- Design GoodJob::Cron tasks and GoodJob::Batch callbacks to be idempotent and alert on discarded_at growth or stale unfinished executions.
