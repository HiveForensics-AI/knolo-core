---
name: instant-rollback-and-ci-migration-validation
description: Use pgroll rollback cleanly when canary metrics degrade and validate migration JSON/YAML files in CI.
---
# Instant Canary Rollbacks & Automated Migration Validation

## Operational Guidance
- If canary error rates spike before completion, run pgroll rollback to drop the new virtual schema, temporary columns, and triggers cleanly without losing data written by v1 replicas.
- Validate migration sequence integrity and dry-run pgroll start/complete cycles against an ephemeral Postgres container on every pull request.
