---
name: git-sync-and-pinned-script-lockfiles
description: Version Windmill scripts and flows in Git via wmill sync with committed dependency lockfiles for reproducible runs.
---
# Git-Synced Flows & Deterministic Dependency Lockfiles

## Operational Guidance
- Promote Windmill scripts, flows, and schedules through Git branches (staging -> main) using wmill sync push rather than editing production scripts directly in the web UI, preserving full code-review diffs and rollback history.
- Commit generated .lock files alongside Python/TypeScript scripts so workers install exact dependency versions offline or from cache instead of resolving floating latest packages on every cold job.
