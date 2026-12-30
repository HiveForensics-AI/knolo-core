---
name: containerd-runtimeclass-integration
description: Wire youki into containerd as an opt-in RuntimeClass handler alongside runc for safe gradual adoption.
---
# Opt-In containerd RuntimeClass Integration for youki

## Operational Guidance
- Register youki in containerd config.toml under plugins.cri.containerd.runtimes.youki with BinaryName pointing to the pinned youki binary and SystemdCgroup=true, exposing it via a dedicated Kubernetes RuntimeClass.
- Roll out youki initially to stateless microservice canary pools and verify container creation latency, exec/attach streams, and OOM-kill exit code reporting against runc baselines.
