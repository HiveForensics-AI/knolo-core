---
name: signature-policy-and-registry-mirrors
description: Enforce /etc/containers/policy.json image signature verification and pull-through mirrors in CRI-O.
---
# Cryptographic policy.json Enforcement & Registry Mirrors

## Operational Guidance
- Configure /etc/containers/registries.conf.d/ with internal pull-through mirrors and unqualified-search-registries narrowed to approved corporate registries so short image names cannot be hijacked.
- Enable Cosign/sigstore verification in /etc/containers/policy.json for production namespaces so CRI-O rejects unsigned or tampered images directly at pull time before container creation.
