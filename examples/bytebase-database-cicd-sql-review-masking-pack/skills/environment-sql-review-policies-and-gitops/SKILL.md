---
name: environment-sql-review-policies-and-gitops
description: Enforce tiered SQL Review rules across dev/staging/prod and trigger Bytebase rollouts from GitOps pull requests.
---
# Tiered SQL Review Policies & GitOps Schema Rollouts

## Operational Guidance
- Configure Bytebase SQL Review policies per environment (advisory in staging, blocking in prod) to catch missing WHERE clauses, full-table rewrites, unindexed foreign keys, and naming violations before review.
- Bind production databases to GitOps workflows (GitHub/GitLab integration) so every schema change is code-reviewed in Git, linted automatically, and applied with a full audit trail.
