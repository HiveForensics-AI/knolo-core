---
name: task-queue-tuning-and-persistence-shards
description: Avoid schedule-to-start latency spikes under bursty workflow backlogs.
---
# Task Queue Poller Sizing & Persistence Shard Planning

## Operational Guidance
- Set numHistoryShards deliberately at Temporal cluster creation (e.g., 512 or 4096—cannot be changed in place) and monitor temporal_workflow_task_schedule_to_start_latency.
- Configure explicit Activity RetryPolicy non-retryable error types and HeartbeatTimeout on long-running workers so hung jobs fail over fast.
