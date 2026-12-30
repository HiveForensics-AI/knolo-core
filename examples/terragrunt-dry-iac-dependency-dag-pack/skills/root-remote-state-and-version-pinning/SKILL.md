---
name: root-remote-state-and-version-pinning
description: Generate deterministic per-stack S3/GCS remote state blocks and pin module refs across Terragrunt environments.
---
# DRY Remote State Generation & Pinned Module Tags

## Operational Guidance
- Centralize remote_state and provider generation in a root root.hcl using path_relative_to_include() so every account/region/stack automatically gets an isolated state key with zero copy-paste drift.
- Pin Terragrunt terraform.source URLs to immutable Git tags or commit SHAs (never ?ref=main) so staging and production promote module versions explicitly through Git PRs.
