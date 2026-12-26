---
name: keepalived-split-brain-and-garp-hygiene
description: Detect and prevent Keepalived dual-MASTER split-brain by permitting IP protocol 112, tuning GARP refresh, and monitoring vrrp_instance state.
---
# Split-Brain Prevention & GARP Convergence

## Network Verification
- Explicitly allow VRRP (`proto 112` / `iptables -A INPUT -p vrrp -j ACCEPT`) between peer interfaces; firewalling VRRP advertisements causes both nodes to claim MASTER simultaneously.
- Configure `garp_master_refresh 60` and `garp_master_repeat 3` so upstream L2 switches update MAC/ARP tables immediately after failover.
- Export Keepalived SNMP/Prometheus metrics (`keepalived_vrrp_state`) and page immediately if more than one peer reports `MASTER` for the same `virtual_router_id`.
