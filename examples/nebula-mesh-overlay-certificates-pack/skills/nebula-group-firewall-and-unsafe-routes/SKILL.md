---
name: nebula-group-firewall-and-unsafe-routes
description: Enforce default-deny Nebula inbound/outbound firewall rules and explicit metrics on unsafe_routes gateways.
---
# Default-Deny Group Firewalls & Subnet Gateway Isolation

## Operational Guidance
- Write explicit firewall.inbound rules matching both group and port/proto (e.g. port: 5432, proto: tcp, groups: [app-tier]) instead of host: any, keeping Nebula's default-deny posture intact even inside the overlay.
- Constrain tun.unsafe_routes gateway nodes with install: true, explicit metric weights for active/passive failover, and strict firewall.inbound checks on cidr ranges so legacy VPC subnets cannot bypass group ACLs.
