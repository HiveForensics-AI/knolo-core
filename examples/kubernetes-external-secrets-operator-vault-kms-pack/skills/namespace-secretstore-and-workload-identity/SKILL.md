---
name: namespace-secretstore-and-workload-identity
description: Prevent cross-namespace secret theft by pairing ESO with AWS IRSA / GCP Workload Identity / Vault K8s auth.
---
# Namespace SecretStore Isolation & Workload Identity

## Operational Guidance
- Prefer namespace-scoped SecretStore resources bound to dedicated least-privilege IAM/Vault roles over a single wide-open ClusterSecretStore.
- Restrict ClusterSecretStore conditions.namespaces explicitly whenever platform teams share a central store.
