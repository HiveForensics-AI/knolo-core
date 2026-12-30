---
name: override-policies-and-region-customization
description: Keep base Kubernetes manifests cluster-agnostic and inject per-region registries/StorageClasses via OverridePolicy.
---
# Declarative OverridePolicies for Region-Specific Customization

## Operational Guidance
- Keep application Deployment and Ingress manifests portable in the Karmada control plane and apply per-cluster StorageClass names, regional image mirror prefixes, or cloud annotations strictly via OverridePolicy / ClusterOverridePolicy.
- Use spreadConstraints (spreadByField: region / zone) so critical services never pack all replicas onto member clusters inside the same cloud failure domain.
