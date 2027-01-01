---
name: udp-relay-and-acl-ssrf-protection
description: Prevent proxy relays from probing private RFC1918 or cloud metadata endpoints.
---
# TCP/UDP Dual Mode & Outbound SSRF ACL Blocking

## Operational Guidance
- Load an outbound ACL file blocking 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, and 169.254.169.254 so compromised clients cannot pivot into internal infrastructure.
- Set explicit udp_timeout and udp_max_associations limits to keep NAT/conntrack memory bounded under gaming or QUIC workloads.
