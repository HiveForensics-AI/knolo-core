---
name: git-storage-backend-and-pr-reviews
description: Run Flipt against a Git repository storage backend so every flag rollout goes through peer-reviewed PRs.
---
# GitOps Declarative Feature Flags & Zero-DB Read-Only Serving

## Operational Guidance
- Configure Flipt with storage.type=git (or OCI/S3 declarative storage) in production so flag toggles and percentage rollouts are peer-reviewed in Git PRs, validated with flipt validate in CI, and rolled back with git revert.
- Run stateless Flipt server replicas syncing read-only from Git/OCI without needing a mutable production database on the flag evaluation path.
