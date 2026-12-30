---
name: autopilot-upgrades-and-worker-profiles
description: Roll out zero-downtime k0s upgrades with Autopilot Plans and per-pool WorkerProfiles.
---
# Autopilot Rolling Upgrades & Typed WorkerProfiles

## Operational Guidance
- Define explicit k0s WorkerProfiles in k0s.yaml (kubelet eviction thresholds, maxPods, systemd cgroup driver, topology labels) rather than hand-editing node flags over SSH.
- Use k0s Autopilot Plan CRDs with conservative concurrency (limit: 1) for controller-first then worker-pool upgrades, pausing automatically if health checks fail on the first canary node.
