---
name: frr-bgp-evpn-vxlan-fabric-hygiene
description: Operate stable BGP-EVPN VXLAN fabrics on FRRouting by reserving 50+ bytes underlay MTU, separating eBGP ASN numbering, and configuring Anycast Gateways.
---
# FRR BGP-EVPN VXLAN Fabric Architecture

## Fabric Invariants
- Reserve at least **50 bytes** (IPv4) or **70 bytes** (IPv6) of underlay MTU headroom (typically `MTU 9000`–`9216` on spine/leaf links) so `evpn` VXLAN-encapsulated 1500-byte tenant frames never fragment or silently blackhole.
- Use `ebgp-requires-policy` with explicit inbound/outbound `route-map` + `ip prefix-list` filters on every BGP neighbor so a misconfigured leaf can never leak default routes or hijack spine loopbacks.
- Configure symmetric IRB (L3VNI per tenant VRF) with identical Anycast Gateway MAC/IP across leaf VTEPs for optimal east-west routing.
