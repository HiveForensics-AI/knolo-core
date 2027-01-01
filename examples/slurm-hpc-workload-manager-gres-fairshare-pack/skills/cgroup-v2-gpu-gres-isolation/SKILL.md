---
name: cgroup-v2-gpu-gres-isolation
description: Prevent runaway HPC jobs from OOM-killing neighbor workloads or grabbing unallocated GPUs.
---
# cgroup v2 Memory/CPU & GPU GRES Isolation

## Operational Guidance
- Configure ProctrackType=proctrack/cgroup and TaskPlugin=task/affinity,task/cgroup with ConstrainRAMSpace=yes and ConstrainDevices=yes in cgroup.conf.
- Define AutoDetect=nvml (or explicit gres.conf device paths) so jobs only see their requested --gres=gpu:N devices via cgroup device filters.
