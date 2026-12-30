---
name: global-assertions-and-net-tuning
description: Enforce Gatling global SLA assertions in CI and tune ephemeral ports and TLS session reuse on load generators.
---
# Automated SLA Assertions & Load-Generator OS Tuning

## Operational Guidance
- Declare global().responseTime().percentile(99.0).lt(350) and global().failedRequests().percent().lt(0.5) inside setUp(...) so Gatling exits non-zero automatically on regression.
- Raise ulimit -n 65536 and widen net.ipv4.ip_local_port_range on Linux Gatling runners, and decide deliberately between .shareConnections() (service-to-service) and per-virtual-user sockets (browser simulation).
