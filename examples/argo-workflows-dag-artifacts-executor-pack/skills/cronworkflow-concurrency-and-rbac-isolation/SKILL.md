---
name: cronworkflow-concurrency-and-rbac-isolation
description: Guard CronWorkflows with Forbid concurrencyPolicy and per-namespace RBAC SSO scopes.
---
# CronWorkflow Concurrency Guards & Per-Namespace RBAC

## Operational Guidance
- Set concurrencyPolicy: Forbid and explicit successfulJobsHistoryLimit/failedJobsHistoryLimit on CronWorkflows so slow ETL runs do not stack overlapping backfill pods.
- Isolate Argo Server UI with OIDC SSO RBAC rules mapping IdP groups to namespace-scoped ServiceAccounts rather than sharing a single cluster-admin token.
