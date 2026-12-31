---
name: isolated-task-runners-and-storage-retention
description: Run untrusted Python/Node scripts in ephemeral Docker/Kubernetes task runners and purge internal storage.
---
# Ephemeral Task Runners & Internal Storage Retention Hygiene

## Operational Guidance
- Execute script tasks via io.kestra.plugin.scripts.runner.docker.Docker or Kubernetes TaskRunners with explicit CPU/memory limits and pinned image digests instead of running directly on worker hosts.
- Back Kestra internal storage with S3/GCS and schedule io.kestra.plugin.core.storage.PurgeCurrentExecutionFiles / PurgeExecutions flows so old logs and temporary CSV outputs do not accumulate indefinitely.
