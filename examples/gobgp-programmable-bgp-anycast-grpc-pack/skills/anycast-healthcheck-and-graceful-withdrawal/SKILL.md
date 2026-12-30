---
name: anycast-healthcheck-and-graceful-withdrawal
description: Couple GoBGP gRPC VIP announcements to local application health probes with graceful maintenance withdrawal.
---
# Health-Coupled Anycast VIPs & Zero-Drop Maintenance Withdrawal

## Operational Guidance
- Drive GoBGP AddPath/DeletePath gRPC calls from a dedicated local health-check sidecar with hysteresis (3 consecutive failures to withdraw, 3 passes to re-announce) so flapping backend checks do not trigger upstream BGP route dampening.
- During planned node drains, withdraw Anycast routes via GoBGP (or raise AS-path prepend / GRACEFUL_SHUTDOWN community 65535:0) at least 15-30 seconds before stopping ingress proxies.
