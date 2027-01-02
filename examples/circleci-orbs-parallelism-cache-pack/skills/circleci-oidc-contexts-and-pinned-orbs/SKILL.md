---
name: circleci-oidc-contexts-and-pinned-orbs
description: Harden CircleCI supply chain security with CIRCLE_OIDC_TOKEN_V2, branch-restricted contexts, and exact x.y.z orb versions.
---
# Context Isolation & Orb Supply-Chain Security

## Security Rules
- Exchange `CIRCLE_OIDC_TOKEN_V2` for short-lived AWS/GCP credentials via IAM OIDC trust policies matching `org-id`, `project-id`, and `vcs-branch`, eliminating static secrets in project settings.
- Restrict production deployment **Contexts** to authorized security groups and protected branches (`filters: { branches: { only: main } }`), and never expose secrets to forked PR builds.
- Pin all third-party Orbs to exact `major.minor.patch` versions (never `@volatile` or floating `@1`) and prefer certified/audited orbs.
