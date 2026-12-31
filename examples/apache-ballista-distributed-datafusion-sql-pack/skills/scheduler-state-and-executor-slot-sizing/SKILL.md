---
name: scheduler-state-and-executor-slot-sizing
description: Match Ballista executor concurrent_tasks to physical vCPUs and isolate scheduler metadata state.
---
# Executor Slot Sizing & Scheduler Metadata Durability

## Operational Guidance
- Set --concurrent-tasks on each Ballista executor to match container CPU limits and size shuffle_partitions according to cluster core count so wide hash joins neither underutilize nodes nor create tiny-partition overhead.
- Monitor scheduler job-queue depth and executor heartbeat intervals so preempted spot executors reschedule failed stages cleanly.
