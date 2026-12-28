---
name: metallb-ip-pool-scoping-and-namespace-isolation
description: Prevent accidental public IP exposure in bare-metal Kubernetes by isolating MetalLB IPAddressPools per namespace and setting autoAssign:false on public CIDRs.
---
# IPAddressPool Governance & Safety

## Pool Isolation
- Set `autoAssign: false` on public internet-routable `IPAddressPool` resources (requiring explicit `metallb.universe.tf/address-pool: public-edge` annotation + `serviceAllocation.namespaces` restriction to `ingress-system`) so a stray developer `type: LoadBalancer` Service never grabs a public IP accidentally.
- Reserve MetalLB IP ranges completely outside your VLAN's DHCP server pools and static host allocations to prevent IP conflicts.
- Use explicit `BGPAdvertisement` `aggregationLength: 32` (host `/32` routes) and BGP communities to control router propagation.
