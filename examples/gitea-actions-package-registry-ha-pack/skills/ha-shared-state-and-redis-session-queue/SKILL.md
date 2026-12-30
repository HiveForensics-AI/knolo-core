---
name: ha-shared-state-and-redis-session-queue
description: Back multi-replica Gitea deployments with PostgreSQL, Redis sessions/queues, and S3/NFS shared repo storage.
---
# Multi-Replica Gitea HA Architecture & Shared State Hygiene

## Operational Guidance
- Configure multi-node Gitea with PostgreSQL, Redis for [session], [cache], and [queue], and S3-compatible object storage for LFS/packages/avatars while mounting shared POSIX/NVMe storage strictly for bare Git repositories.
- Verify internal token and secret keys (SECRET_KEY, INTERNAL_TOKEN, LFS_JWT_SECRET) are identical across all Gitea replicas and persisted in an external secrets manager.
