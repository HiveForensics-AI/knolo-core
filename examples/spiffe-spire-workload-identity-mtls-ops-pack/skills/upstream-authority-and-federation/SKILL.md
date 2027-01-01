---
name: upstream-authority-and-federation
description: Establish zero-trust mTLS across multi-cluster and hybrid environments.
---
# Upstream Authority Chaining & Cross-Cluster Federation

## Operational Guidance
- Chain SPIRE Server to an HSM/KMS or Vault UpstreamAuthority so intermediate signing CAs rotate automatically without service restarts.
- Configure SPIFFE trust bundle federation endpoints over HTTPS WebPKI or SPIFFE auth to authenticate cross-region services cleanly.
