---
name: scoped-upload-tokens-and-immutable-releases
description: Enforce volatile=False on production devpi indexes and issue narrow devpi-tokens for CI wheel uploads.
---
# Immutable Production Indexes & Scoped CI Upload Tokens

## Operational Guidance
- Set volatile=False on production release indexes so published wheel versions cannot be overwritten or deleted, preserving deterministic pip/uv lockfile hashes across every environment.
- Use devpi-tokens with short expiry and per-index upload permissions instead of sharing the root user password across GitHub Actions/GitLab CI jobs.
