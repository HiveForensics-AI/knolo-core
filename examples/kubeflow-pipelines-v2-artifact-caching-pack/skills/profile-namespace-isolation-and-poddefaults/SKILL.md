---
name: profile-namespace-isolation-and-poddefaults
description: Isolate ML teams in Kubeflow Profiles with scoped ServiceAccounts, PodDefaults, and GPU quotas.
---
# Multi-Tenant Kubeflow Profiles & PodDefault Secret Hygiene

## Operational Guidance
- Provision one Kubeflow Profile namespace per team with dedicated Kubernetes ResourceQuotas, LimitRanges, and cloud IAM workload-identity ServiceAccounts so experiments cannot read another team's S3 prefix or exhaust shared GPU nodes.
- Inject common proxy, registry CA, or Vault secret mounts cleanly via namespace-scoped PodDefaults rather than hardcoding credentials inside pipeline Python definitions.
