---
name: acks-late-idempotency-and-visibility-timeout
description: Prevent silent duplicate task execution and lost jobs on worker OOM kills.
---
# acks_late Idempotency & Redis visibility_timeout Traps

## Operational Guidance
- Combine task_acks_late=True and task_reject_on_worker_lost=True only on idempotent Celery tasks, and set worker_prefetch_multiplier=1 so long tasks do not hoard queued messages.
- When using Redis as the Celery broker, set visibility_timeout strictly higher than your longest task runtime + ETA delay, otherwise Redis redelivers still-running jobs.
