---
name: real-ip-trust-and-bad-behavior-thresholds
description: Configure PROXY_REAL_IP_FROM accurately so BunkerWeb bad-behavior bans target attackers rather than upstream CDNs.
---
# Trusted Upstream Proxy CIDRs & Bad-Behavior Banning

## Operational Guidance
- Restrict PROXY_REAL_IP_FROM strictly to your CDN or load balancer subnets so attackers cannot spoof X-Forwarded-For to bypass per-IP rate limits or trigger bans against legitimate users.
- Tune BAD_BEHAVIOR_STATUS_CODES, BAD_BEHAVIOR_THRESHOLD, and WHITELIST_IP (monitoring probes and office NAT gateways) to prevent automated health checks from self-banning.
