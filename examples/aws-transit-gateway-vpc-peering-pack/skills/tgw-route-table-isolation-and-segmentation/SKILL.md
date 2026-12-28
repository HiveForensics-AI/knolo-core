---
name: tgw-route-table-isolation-and-segmentation
description: Prevent flat-network lateral movement in AWS Transit Gateway by disabling default route association/propagation and isolating Prod, Dev, and Inspection tables.
---
# AWS Transit Gateway Segmentation & Route Isolation

## Network Isolation Rules
- Always disable `DefaultRouteTableAssociation` and `DefaultRouteTablePropagation` when creating an AWS `transit-gateway`—leaving defaults enabled creates a flat full-mesh where dev/sandbox VPCs can route straight to production databases.
- Create explicit TGW route tables per trust zone (`rtb-prod`, `rtb-nonprod`, `rtb-shared`, `rtb-inspection`) and add static blackhole routes (`0.0.0.0/0` or cross-env supernets) where direct spoke-to-spoke routing is forbidden.
- Attach dedicated `/28` TGW attachment subnets in every active AZ (separate from workload subnets) so TGW ENIs never compete for workload IPs.
