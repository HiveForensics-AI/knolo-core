---
name: conditional-forwarding-and-loop-guards
description: Resolve local DHCP hostnames safely without triggering forwarding loops between router and Pi-hole.
---
# Conditional Forwarding & DNS Loop Guardrails

## Operational Guidance
- Configure conditional forwarding only for the exact local LAN CIDR and search domain, ensuring the upstream router WAN DNS does not point back to Pi-hole.
- Set RATE_LIMIT appropriately for NATed subnets and monitor FTL max-concurrent-queries warnings when container fleets burst lookups.
