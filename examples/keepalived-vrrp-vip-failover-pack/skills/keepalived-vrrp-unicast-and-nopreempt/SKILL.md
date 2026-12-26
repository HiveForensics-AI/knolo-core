---
name: keepalived-vrrp-unicast-and-nopreempt
description: Prevent VRRP VIP flapping and cloud multicast drops in Keepalived using unicast_peer, nopreempt, and net.ipv4.ip_nonlocal_bind=1.
---
# Keepalived VRRP Unicast & Anti-Flapping Standards

## High-Availability Rules
- Configure explicit `unicast_src_ip` and `unicast_peer` blocks in `keepalived` on cloud VPCs and routed L3 fabrics where multicast VRRP (`224.0.0.18`, IP proto 112) is blocked.
- Set `state BACKUP` with `nopreempt` on both nodes (distinguished by `priority 150` vs `100`) so a recovered node does not cause an unnecessary second failover blip.
- Enable `net.ipv4.ip_nonlocal_bind = 1` via sysctl so NGINX/HAProxy can bind to the floating VIP even while the host is in BACKUP state.
