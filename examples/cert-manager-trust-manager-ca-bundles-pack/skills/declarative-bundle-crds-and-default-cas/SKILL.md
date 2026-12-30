---
name: declarative-bundle-crds-and-default-cas
description: Combine Mozilla default CAs with internal enterprise root CAs declaratively using trust-manager Bundle CRDs.
---
# Declarative trust-manager Bundles & Combined Public/Private Trust

## Operational Guidance
- Use trust-manager Bundle CRDs combining useDefaultCAs: true with internal cert-manager root CA Secrets so application pods receive one unified, automatically updated ca-certificates.crt ConfigMap across namespaces.
- Scope Bundle target.namespaceSelector explicitly to labeled workload namespaces rather than blindly syncing large trust ConfigMaps into every system or sandbox namespace.
