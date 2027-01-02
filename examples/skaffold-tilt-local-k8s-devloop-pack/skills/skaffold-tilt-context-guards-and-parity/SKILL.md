---
name: skaffold-tilt-context-guards-and-parity
description: Prevent engineers from accidentally running Skaffold or Tilt dev deployments against production clusters using allow_k8s_contexts and profile/overlay guards.
---
# Kube-Context Safety Guards & Manifest Parity

## Safety Invariants
- Always lock local `skaffold` (`kubeContext` / `activation`) and Tilt (`allow_k8s_contexts(['kind-dev', 'minikube', 'docker-desktop', 'k3d-dev'])`) strictly to explicit local/sandbox cluster contexts so a developer who ran `kubectl` against prod 5 minutes ago can never wipe prod workloads.
- Share the exact same base Kustomize/Helm manifests between local dev and production, applying thin `overlays/dev` patches only for replica count (`1`), smaller CPU/RAM requests, and live-sync mounts.
- Never commit personal registry credentials or plaintext dev secrets into `skaffold.yaml` or `Tiltfile`.
