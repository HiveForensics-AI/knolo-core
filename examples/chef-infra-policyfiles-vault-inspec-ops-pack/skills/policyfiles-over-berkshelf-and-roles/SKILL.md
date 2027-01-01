---
name: policyfiles-over-berkshelf-and-roles
description: Replace mutable environments and roles with deterministic Policyfile.lock.json artifacts.
---
# Immutable Chef Policyfiles & Lockfile Promotion

## Operational Guidance
- Export and push Chef Policyfiles (chef install / chef push) across dev, staging, and prod policy groups so exact cookbook revisions are promoted atomically.
- Test cookbooks locally with Test Kitchen and InSpec profiles in CI before publishing policy updates to the Chef Infra Server.
