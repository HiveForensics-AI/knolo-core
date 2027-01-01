---
name: access-control-and-unbound-control-telemetry
description: Restrict recursive access to trusted prefixes and export stats via local TLS control sockets.
---
# ACL Isolation & unbound-control Telemetry

## Operational Guidance
- Default access-control: 0.0.0.0/0 refuse and explicitly allow only internal RFC1918/ULA prefixes before exposing port 53.
- Use unbound-control stats_noreset via Unix domain socket or loopback TLS for Prometheus scraping without clearing live counters.
