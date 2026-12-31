---
name: minimal-container-sandboxing-and-log-auditing
description: Run Tinyproxy/Privoxy as read-only non-root sidecars streaming blocked/allowed URL logs to stdout.
---
# Read-Only Sidecar Hardening & Egress Audit Telemetry

## Operational Guidance
- Deploy egress proxies as read-only rootfs, non-root containers with drop-all Linux capabilities and tight memory limits (32-64 MiB), writing structured access/deny logs to stdout for Kubernetes log collection.
- Alert on repeated proxy deny spikes from sandbox pods as an early signal of misconfigured dependencies or unauthorized data exfiltration attempts.
