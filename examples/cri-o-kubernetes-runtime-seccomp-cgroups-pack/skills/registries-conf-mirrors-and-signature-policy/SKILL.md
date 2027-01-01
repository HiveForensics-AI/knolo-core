---
name: registries-conf-mirrors-and-signature-policy
description: Eliminate Docker Hub rate limits and enforce Cosign/Sigstore image verification.
---
# registries.conf Pull-Through Mirrors & Signature Policy

## Operational Guidance
- Configure /etc/containers/registries.conf.d/ with local pull-through mirror endpoints and unqualified-search-registries locked down to prevent image typosquatting.
- Enforce /etc/containers/policy.json signature rules for production namespaces so unsigned images are rejected at CRI pull time.
