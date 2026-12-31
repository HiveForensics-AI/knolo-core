---
name: orphan-cleanup-and-worker-concurrency
description: Schedule Pulp orphan cleanup jobs and size PostgreSQL, Redis, and pulpcore-worker pools for large syncs.
---
# Orphan Cleanup Scheduling & Worker/Database Scaling

## Operational Guidance
- Run scheduled orphan cleanup with a safe orphan_protection_time (e.g., 1440 minutes) after pruning old RepositoryVersions so S3/filesystem artifact stores reclaim space without racing active syncs.
- Scale stateless pulpcore-content pods horizontally behind NGINX/CDN for heavy CI downloads while keeping pulpcore-worker count aligned with PostgreSQL connection limits.
