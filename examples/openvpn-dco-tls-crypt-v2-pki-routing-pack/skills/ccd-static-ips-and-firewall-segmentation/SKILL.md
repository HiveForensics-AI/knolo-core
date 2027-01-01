---
name: ccd-static-ips-and-firewall-segmentation
description: Assign deterministic client IPs and enforce least-privilege firewall zones across VPN peers.
---
# Client-Config-Dir Static IPs & Subnet Isolation

## Operational Guidance
- Disable client-to-client by default and assign fixed /30 or topology subnet IPs via client-config-dir (ccd) files matched to verified certificate CNs.
- Apply nftables/iptables forward rules per VPN client IP rather than trusting the entire tun0 pool to reach internal production subnets.
