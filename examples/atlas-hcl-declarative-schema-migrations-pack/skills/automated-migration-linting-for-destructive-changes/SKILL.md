---
name: automated-migration-linting-for-destructive-changes
description: Block unsafe table drops, lock-heavy index builds, and backward-incompatible renames using atlas migrate lint.
---
# Automated Destructive-Change & Lock Linting in CI

## Operational Guidance
- Run atlas migrate lint --latest 1 (or --git-base origin/main) on every pull request with destructive, data_dependent, and backward_incompatible analyzers configured to fail CI unless explicitly reviewed.
- Configure pre-migration checks and CONCURRENTLY index creation directives where supported to prevent long table locks during zero-downtime deployments.
