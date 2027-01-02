---
name: volumes-and-migration-predeploy
description: Run schema migrations in preDeployCommand and back up stateful Railway volumes off-platform.
---
# Pre-Deploy Migrations, Persistent Volume Limits & Off-Site Backups

## Stateful Safety
- Execute idempotent database migrations inside `preDeployCommand` rather than inside the web `startCommand` so multi-replica services never race on DDL locks during rollout.
- Remember that services with attached persistent volumes cannot scale horizontally across multiple replicas and experience brief mount handoff downtime; run scheduled `pg_dump`/object backups to external S3/R2 storage.
