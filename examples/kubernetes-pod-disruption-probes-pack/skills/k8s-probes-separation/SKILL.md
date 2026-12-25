---
name: k8s-probes-separation
description: Avoiding cascading restart storms by keeping external dependency checks out of livenessProbe and sizing startupProbe.
---

# Kubernetes Startup, Readiness & Liveness Probe Separation

## Probe Design Rules
- Never check downstream databases or third-party APIs inside `livenessProbe`: if a dependency blips, kubelet kills and restarts every healthy pod simultaneously, causing a thundering-herd outage.
- Use `startupProbe` for slow-booting runtimes, `readinessProbe` to gate Service endpoints (may check critical local warmup), and a lightweight self-only `livenessProbe` that fails only on unrecoverable internal deadlocks.
