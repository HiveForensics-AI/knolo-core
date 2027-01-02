---
name: nomad-update-stanza-and-auto-revert
description: Prevent broken deployments across HashiCorp Nomad clusters using explicit update stanzas, Consul/native health checks, and auto_revert.
---
# Nomad Rolling Updates & Auto-Revert Discipline

## Deployment Safety
- Always define an explicit `update` stanza in `nomad` service jobs (`max_parallel = 1`, `health_check = "checks"`, `min_healthy_time = "30s"`, `healthy_deadline = "5m"`, `auto_revert = true`) so unhealthy releases roll back automatically.
- Use `canary = 1` with `auto_promote = false` for high-risk services, verifying error rates before promoting the remaining allocations.
- Configure `kill_timeout` and `kill_signal = "SIGTERM"` on tasks paired with `shutdown_delay = "5s"` so load balancers deregister allocations before sockets close.
