---
name: addon-framework-and-delete-options
description: Distribute cluster-wide agents via OCM ManagedClusterAddOns with safe orphan vs foreground deleteOptions.
---
# ManagedClusterAddOn Lifecycle & Safe ManifestWork Deletion

## Operational Guidance
- Package fleet-wide observability, policy, and GitOps agents as OCM ManagedClusterAddOns with pinned helm/manifest templates so add-on upgrades roll out consistently across hundreds of spoke clusters.
- Configure ManifestWork deleteOption (Orphan vs Foreground) deliberately on stateful CRDs and databases so detaching a spoke cluster from the Hub never accidentally deletes live production PersistentVolumes.
