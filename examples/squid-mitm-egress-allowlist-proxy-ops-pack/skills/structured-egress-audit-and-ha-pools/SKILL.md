---
name: structured-egress-audit-and-ha-pools
description: Maintain full forensic traceability for outbound calls.
---
# Structured Egress Audit Logs & High-Availability Proxy Pools

## Operational Guidance
- Log client IP, CONNECT SNI host, HTTP status, bytes transferred, and upstream latency to a central SIEM with logrotate/FIFO safety.
- Deploy redundant Squid instances behind an internal TCP load balancer with health checks so proxy patching causes zero egress downtime.
