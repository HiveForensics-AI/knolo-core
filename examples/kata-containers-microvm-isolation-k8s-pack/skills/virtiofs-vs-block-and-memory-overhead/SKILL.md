---
name: virtiofs-vs-block-and-memory-overhead
description: Account for per-pod guest kernel RAM and optimize filesystem I/O inside Kata pods.
---
# virtio-fs Cache Tuning, Overhead Budgeting & Pod Limits

## Operational Guidance
- Define explicit overhead.podFixed CPU/memory values on Kata RuntimeClass so the Kubernetes scheduler accounts for each microVM hypervisor and guest kernel footprint.
- Tune virtio_fs_cache (auto/none) and prefer direct block-backed storage (e.g., devicemapper or CSI block volumes) for heavy random-I/O workloads.
