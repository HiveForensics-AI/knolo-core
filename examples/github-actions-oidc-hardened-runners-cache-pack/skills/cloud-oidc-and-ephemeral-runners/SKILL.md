---
name: cloud-oidc-and-ephemeral-runners
description: Replace static cloud access keys and stop persistent runner compromise.
---
# Short-Lived Cloud OIDC Federation & Ephemeral Self-Hosted Runners

## Operational Guidance
- Authenticate deployments to AWS/GCP/Azure via GitHub Actions OIDC tokens scoped to exact repository, environment, and protected branch/tag sub claims.
- Run self-hosted runners strictly in ephemeral single-job mode (ARC/autoscaled VMs) with egress filtering and separate cache scopes per trust boundary.
