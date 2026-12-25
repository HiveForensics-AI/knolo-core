---
name: gha-oidc-ephemeral-runners
description: Replacing long-lived AWS/GCP/Azure keys with scoped OIDC trust policies and single-use runners.
---

# GitHub Actions Cloud OIDC Federation & Ephemeral Self-Hosted Runners

## Secretless Cloud Auth
- Replace static cloud access keys with GitHub OIDC (`id-token: write`) scoped strictly by `sub` claim (`repo:org/repo:environment:production`) plus protected deployment environments requiring reviewer approval.
- Never attach persistent self-hosted runners to public repos; use ephemeral single-job VMs/containers that are destroyed after every job.
