---
name: binpack-vs-spread-and-node-affinity
description: Combine Volcano binpack plugin with GPU topology/NVLink locality to eliminate fragmented GPU nodes.
---
# GPU Bin-Packing & Minimizing Multi-GPU Fragmentation

## Operational Guidance
- Enable the Volcano binpack plugin weighted heavily toward nvidia.com/gpu on shared training pools so single-GPU jobs pack onto partially used nodes and leave whole 8-GPU nodes intact for distributed multi-GPU jobs.
- Reserve dedicated taints/tolerations for latency-sensitive online inference pools so Volcano batch jobs never contend with production serving workloads.
