---
name: low-footprint-startup-and-cgroup-v2
description: Adopt crun as the default OCI runtime under CRI-O or Podman for minimal memory overhead and fast pod starts.
---
# crun Fast Pod Startup & Native Cgroup v2 Efficiency

## Operational Guidance
- Configure crun as the default low-level OCI runtime on high-density Kubernetes and edge nodes to cut per-container runtime memory footprint and cold-start latency compared to heavier Go-based runtimes.
- Verify host nodes run unified cgroup v2 with full controller delegation (cpu, memory, io, pids) so crun enforces memory.high, memory.max, and io.max deterministically.
