---
name: k8s-namespace-inspection-and-isolation
description: Inspect live Kubernetes containerd pods safely via nerdctl --namespace k8s.io without mutating state.
---
# Read-Only k8s.io Namespace Diagnostics & Isolation

## Operational Guidance
- Use nerdctl --namespace k8s.io ps/inspect/logs strictly for read-only node troubleshooting when kubelet is unresponsive, avoiding manual nerdctl rm/run commands inside the k8s.io namespace that desynchronize kubelet state.
- Run developer local builds and nerdctl compose stacks inside the default rootless nerdctl namespace backed by BuildKit (buildkitd) so local workloads stay completely isolated from system containerd.
