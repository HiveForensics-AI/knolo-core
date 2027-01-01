---
name: sha-pinning-and-least-privilege-tokens
description: Prevent supply-chain tag hijacking and fork PR credential leaks.
---
# Full Commit-SHA Action Pinning & Minimal GITHUB_TOKEN Scope

## Operational Guidance
- Pin all third-party GitHub Actions to immutable 40-character commit SHAs rather than mutable v1/v2 tags and declare top-level permissions: {} with explicit job-level scopes.
- Avoid pull_request_target executing untrusted fork code; keep untrusted builds isolated in read-only pull_request workflows.
