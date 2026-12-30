---
name: gang-scheduling-and-podgroup-minavailable
description: Prevent distributed AI/Spark deadlocks using Volcano PodGroup minMember and minResources gang scheduling.
---
# Volcano Gang Scheduling & All-or-Nothing Deadlock Prevention

## Operational Guidance
- Set PodGroup minMember and minResources accurately on multi-node PyTorch/MPI VolcanoJobs so vc-scheduler allocates all required workers atomically instead of deadlocking two half-scheduled jobs on partial GPUs.
- Configure explicit maxRetry and PodEvicted/TaskFailed policies on VolcanoJob specs so a single failing GPU rank triggers clean job-level recovery rather than hanging indefinitely.
