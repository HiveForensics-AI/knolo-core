---
name: ebpf-runtime-reachability-filtering
description: Use Kubescape node-agent eBPF ApplicationProfiles to prioritize reachable CVEs over dormant image packages.
---
# Runtime eBPF Relevancy & Reachable CVE Prioritization

## Operational Guidance
- Enable capabilities.relevancy=enable in the Kubescape Helm operator so the eBPF node-agent records opened binaries and shared libraries per workload (ApplicationProfile) and filters out unreachable base-image CVEs.
- Allow learningPeriod (24h in staging/prod) to stabilize before generating least-privilege SeccompProfile and NetworkNeighborhood recommendations for admission enforcement.
