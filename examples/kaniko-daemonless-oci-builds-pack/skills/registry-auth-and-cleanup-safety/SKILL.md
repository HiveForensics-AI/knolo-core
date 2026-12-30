---
name: registry-auth-and-cleanup-safety
description: Mount short-lived registry credentials cleanly and isolate multi-target builds with --cleanup.
---
# Short-Lived Registry Auth & Multi-Stage Cleanup Hygiene

## Operational Guidance
- Provide registry authentication via workload identity (ECR/GAR/ACR credential helpers) or ephemeral projected Kubernetes secrets at /kaniko/.docker/config.json rather than long-lived static push tokens.
- Always enable --cleanup when chaining multiple Kaniko invocations in one container or prefer one fresh Kaniko pod per target image so leftover rootfs files never contaminate a sibling build.
