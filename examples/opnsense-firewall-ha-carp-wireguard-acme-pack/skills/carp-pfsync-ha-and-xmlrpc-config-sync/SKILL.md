---
name: carp-pfsync-ha-and-xmlrpc-config-sync
description: Deploy redundant OPNsense firewalls with CARP VIPs, dedicated pfsync links, and automatic XMLRPC config sync.
---
# CARP Active-Backup HA, pfsync State Sync & XMLRPC Hygiene

## Operational Guidance
- Connect primary and backup OPNsense appliances via a dedicated direct pfsync VLAN/cable so firewall state tables and XMLRPC config changes replicate cleanly without traversing untrusted WAN segments.
- Assign CARP Virtual IPs across WAN/LAN/VLAN interfaces with lower advskew on the primary and verify DHCP/Unbound/WireGuard failover behavior during scheduled maintenance drills.
