---
name: remote-cache-credentials-and-pull-scoping
description: Keep DVC remote credentials in local config, use --jobs parallelism, and pull only required stage artifacts.
---
# Credential-Free Remote Config & Scoped Artifact Pulls

## Operational Guidance
- Configure shared S3/GCS/Azure remote URLs in .dvc/config while keeping access keys, profiles, or endpoints exclusively in gitignored .dvc/config.local or IAM workload identity.
- Use dvc pull <target.dvc> --jobs 8 in CI and serving containers to fetch only the required model or validation dataset instead of downloading gigabytes of historical raw training dumps.
