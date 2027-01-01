---
name: unicast-vrrp-and-nopreempt-stability
description: Run VIP failover reliably on networks that block multicast.
---
# Unicast VRRP Peers & nopreempt Flap Prevention

## Operational Guidance
- Use unicast_src_ip and unicast_peer in Keepalived vrrp_instance blocks with vrrp_strict disabled where needed, and set state BACKUP + nopreempt on both nodes so a recovered host does not trigger an unnecessary second failover.
- Configure garp_master_refresh so upstream switches update ARP/MAC tables promptly after VIP migration.
