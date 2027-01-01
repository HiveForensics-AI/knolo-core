---
name: graceful-fd-upgrade-and-metrics
description: Perform hitless binary upgrades via Pingora upgrade sockets and expose proxy SLIs.
---
# Zero-Downtime FD Handoff Upgrades & Prometheus Telemetry

## Operational Guidance
- Start Pingora with -u and upgrade_sock configured under systemd ExecReload so the new process inherits listening sockets while the old process drains in-flight streams.
- Export pingora-prometheus service counters on an internal loopback port for upstream latency histograms, connection reuse ratios, and TLS handshake errors.
