---
name: outbound-acl-ssrf-and-bandwidth-ceilings
description: Enforce Hysteria 2 ACL rules rejecting private/metadata IP ranges and set realistic server bandwidth ceilings.
---
# Outbound ACL Private-IP Rejects & Brutal Bandwidth Caps

## Operational Guidance
- Configure acl.inline (or file) with explicit reject(127.0.0.0/8), reject(10.0.0.0/8), reject(172.16.0.0/12), reject(192.168.0.0/16), reject(169.254.0.0/16), and reject(fc00::/7) before allow(all) so clients cannot pivot into internal VPC or cloud metadata services.
- Set bandwidth.up and bandwidth.down realistically to server NIC capacity (or ignoreClientBandwidth: true where shared fairness matters) so aggressive Brutal pacing never triggers ISP UDP policing.
