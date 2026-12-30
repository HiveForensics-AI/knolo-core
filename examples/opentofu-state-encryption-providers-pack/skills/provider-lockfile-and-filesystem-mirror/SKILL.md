---
name: provider-lockfile-and-filesystem-mirror
description: Pin multi-platform provider hashes in .terraform.lock.hcl and serve deterministic registry mirrors.
---
# Multi-Platform Lockfiles & Deterministic Provider Mirrors

## Operational Guidance
- Run tofu providers lock for linux_amd64, linux_arm64, and darwin_arm64 and commit .terraform.lock.hcl so CI runners and developer workstations verify identical provider SHA-256 digests.
- Configure provider_installation filesystem_mirror in tofurc for regulated pipelines so tofu init never makes unapproved outbound downloads at deploy time.
