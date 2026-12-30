---
name: workspace-gpu-provisioning-and-instance-types
description: Size KAITO Workspace resource.instanceType and count accurately for model VRAM and KV-cache headroom.
---
# KAITO Workspace GPU Sizing & Automated Node Provisioning

## Operational Guidance
- Select KAITO Workspace resource.instanceType and node count with at least 25-35% VRAM headroom above raw model weights so vLLM paged KV-cache supports production concurrency without preemption thrash.
- Use explicit labelSelector and preferredNodes (or Karpenter NodePool constraints) so KAITO provisions matching GPU SKUs cleanly and avoids leaking idle GPU instances when Workspaces are deleted.
