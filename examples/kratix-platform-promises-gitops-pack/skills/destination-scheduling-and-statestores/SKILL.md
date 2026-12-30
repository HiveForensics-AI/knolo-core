---
name: destination-scheduling-and-statestores
description: Route Kratix workloads to target Kubernetes clusters via Destination labels and Git/Bucket StateStores.
---
# Label-Driven Destination Scheduling & GitOps StateStores

## Operational Guidance
- Use Kratix Destination matchLabels (environment: prod, region: eu-west, compliance: pci) together with /kratix/metadata/destination-selectors.yaml so Promises schedule databases and services onto compliant worker clusters automatically.
- Back Kratix StateStores with version-controlled Git repositories (synced by Flux or ArgoCD on worker clusters) so every rendered platform output has full Git audit history and clean rollback.
