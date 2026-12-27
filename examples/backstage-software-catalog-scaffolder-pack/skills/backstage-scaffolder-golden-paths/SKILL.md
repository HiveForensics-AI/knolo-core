---
name: backstage-scaffolder-golden-paths
description: Deliver high-adoption Backstage Software Templates that bake in CI, observability, security gates, and least-privilege GitHub App permissions.
---
# Golden-Path Software Templates

## Scaffolder Best Practices
- Design Scaffolder templates around **Golden Paths** that bootstrap production-ready repos (CI pipeline, Dockerfile, health probes, OTel instrumentation, `CODEOWNERS`, `catalog-info.yaml`) with minimal form fields and sensible defaults.
- Authenticate GitHub/GitLab Scaffolder actions using fine-grained **GitHub Apps** (short-lived installation tokens) instead of personal access tokens, and verify dry-run / staging repo creation in CI.
- Version template skeletons cleanly and pair them with automated Renovate/migration PRs so Day-2 fleet upgrades stay manageable.
