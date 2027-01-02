---
name: cloud-run-probes-and-graceful-sigterm
description: Prevent Cloud Run from routing traffic to booting containers or blowing cloud budgets using custom startup probes, SIGTERM drains, and max-instances caps.
---
# Health Probes, Shutdown & Cost Caps

## Resilience Controls
- Configure an explicit HTTP/gRPC **Startup Probe** (`/health/ready`) verifying DB/config initialization before Cloud Run sends live requests, paired with a lightweight **Liveness Probe** (`/health/live`) that does not cascade-kill instances when a downstream DB blips.
- Handle `SIGTERM` cleanly within Cloud Run's **10-second** shutdown grace window (stop accepting new work, flush telemetry/connections, exit 0).
- Always set `--max-instances` calculated from downstream DB connection ceilings (`max_instances * pool_size < DB max_connections`) and DDoS budget protection.
