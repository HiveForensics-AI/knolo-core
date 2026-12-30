---
name: servicegroup-local-vs-virtual-pools
description: Configure PureLB ServiceGroup CRDs cleanly for L2 local subnet pools versus L3 BGP virtual VIP ranges.
---
# PureLB ServiceGroup IPAM & Local vs Virtual Pool Separation

## Operational Guidance
- Separate L2 subnet-local VIPs (ServiceGroup.spec.local) from routed L3 /32 or /128 Anycast VIPs (ServiceGroup.spec.local with dummy interface kube-lb0 advertised by host FRR/BIRD) so bare-metal services never collide with DHCP or node subnets.
- Enable ServiceGroup dual-stack IPv4 + IPv6 ranges explicitly where supported and annotate Services with purelb.io/service-group to bind external vs internal VIP pools deterministically.
