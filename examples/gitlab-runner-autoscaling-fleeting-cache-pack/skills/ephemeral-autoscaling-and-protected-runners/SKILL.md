---
name: ephemeral-autoscaling-and-protected-runners
description: Stop merge-request forks from accessing production deployment runners or caches.
---
# Ephemeral Autoscaled Runners & Protected Branch Isolation

## Operational Guidance
- Separate GitLab Runners into untrusted MR pools and protected-branch release pools (--access-level=ref_protected) with single-job ephemeral VMs or Kubernetes pods.
- Replace static CI/CD cloud secret variables with GitLab id_tokens JWT OIDC federation scoped strictly to project_path and ref_protected.
