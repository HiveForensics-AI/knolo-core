---
name: routing-blocks-and-private-ip-ssrf-defense
description: Block outbound RFC1918, loopback, and cloud metadata ranges via Xray routing blackhole rules.
---
# Outbound Private-IP Blocking & Protocol Sniffing Rules

## Operational Guidance
- Place an explicit routing rule sending geoip:private, 169.254.169.254/32, and bittorrent protocol traffic to the blackhole outbound so relay servers cannot be pivoted into cloud metadata or internal VPC subnets.
- Bind Xray's gRPC stats/control API strictly to 127.0.0.1 and keep loglevel at warning in steady state so access logs do not expose user browsing metadata.
