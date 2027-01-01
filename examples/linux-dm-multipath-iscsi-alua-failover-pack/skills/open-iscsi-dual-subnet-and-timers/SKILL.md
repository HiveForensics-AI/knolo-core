---
name: open-iscsi-dual-subnet-and-timers
description: Bind independent iSCSI NICs per SAN VLAN and shorten replacement_timeout for fast multipath failover.
---
# Open-iSCSI Dual-Fabric Interfaces & Replacement Timeouts

## Operational Guidance
- Create explicit iscsiadm iface bindings per storage NIC on separate subnets with rp_filter=2 (loose) so iSCSI sessions never route asymmetrically across a single link.
- Lower node.session.timeo.replacement_timeout from 120s to 10-15s when DM-Multipath manages failover so failed paths shift to surviving links before application timeouts.
