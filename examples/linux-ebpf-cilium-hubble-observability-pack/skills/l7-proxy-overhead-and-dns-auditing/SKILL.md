---
name: l7-proxy-overhead-and-dns-auditing
description: Scope L7 HTTP/DNS proxy redirection carefully to avoid unnecessary user-space packet hops.
---
# Selective L7 Envoy Interception & DNS Policy Visibility

## Overhead Control
- Enable L7 HTTP/gRPC/DNS visibility selectively on namespaces that require path-level policy or audit trails rather than globally redirecting high-throughput east-west storage traffic through user-space proxies.
- Audit `DNS` response TTLs and `toFQDNs` cache sizes (`tofqdns-endpoint-max-ip-per-hostname`) so CDN IP rotation does not cause intermittent egress drops.
