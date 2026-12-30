---
name: component-disabling-and-registries-yaml
description: Customize K3s cleanly with --disable flags and private mirror registries.yaml for edge/air-gapped fleets.
---
# Declarative Component Overrides & Air-Gapped Registry Mirrors

## Operational Guidance
- Pass explicit --disable=traefik or --disable=servicelb in config.yaml when replacing built-in ingress/LB controllers with Cilium Gateway API or MetalLB so K3s never reinstalls conflicting manifests on restart.
- Configure /etc/rancher/k3s/registries.yaml with internal pull-through mirrors and TLS CA bundles (or pre-stage k3s-airgap-images tarballs) so edge clusters stay resilient when upstream public registries throttle.
