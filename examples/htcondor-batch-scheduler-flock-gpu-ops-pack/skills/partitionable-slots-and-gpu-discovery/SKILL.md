---
name: partitionable-slots-and-gpu-discovery
description: Eliminate stranded CPU/RAM/GPU resources on heterogeneous compute nodes.
---
# Partitionable Dynamic Slots & Automated GPU Allocation

## Operational Guidance
- Configure NUM_SLOTS = 1 with SLOT_TYPE_1_PARTITIONABLE = true and use feature:GPUs so HTCondor dynamically carves exact CPU, memory, disk, and CUDA device slots per job.
- Enable CGROUP_MEMORY_LIMIT_POLICY = soft/hard so runaway batch jobs are cleanly held with HoldReason rather than crashing neighbor slots.
