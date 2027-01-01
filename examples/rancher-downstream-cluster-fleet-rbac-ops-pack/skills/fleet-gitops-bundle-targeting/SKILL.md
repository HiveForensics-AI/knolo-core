---
name: fleet-gitops-bundle-targeting
description: Roll out baseline add-ons and policies across dozens of downstream clusters via Rancher Fleet.
---
# Fleet Multi-Cluster GitOps Bundles & Target Labels

## Operational Guidance
- Use clusterSelector labels and targetCustomizations in fleet.yaml to stage Helm values across dev, staging, and production clusters progressively.
- Keep Fleet GitRepos focused per platform domain and monitor BundleDeployment drift status instead of pushing monolithic mega-repos.
