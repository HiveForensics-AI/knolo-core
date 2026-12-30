---
name: cni-selection-and-airgapped-upgrades
description: Pin RKE2 Cilium/Canal HelmChartConfigs and execute rolling upgrades with system-upgrade-controller.
---
# Declarative HelmChartConfig CNI & Air-Gapped Rolling Upgrades

## Operational Guidance
- Customize RKE2 packaged components (rke2-cilium, rke2-ingress-nginx, rke2-coredns) exclusively via HelmChartConfig manifests under /var/lib/rancher/rke2/server/manifests/ so edits persist across upgrades.
- In air-gapped environments, pre-stage verified rke2-images tarballs (or mirror into an internal OCI registry via registries.yaml) and drive sequential server-then-agent upgrades via Rancher system-upgrade-controller.
