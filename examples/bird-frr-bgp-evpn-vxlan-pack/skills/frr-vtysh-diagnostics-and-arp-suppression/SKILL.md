---
name: frr-vtysh-diagnostics-and-arp-suppression
description: Cut broadcast storms in EVPN VXLAN overlays with ARP/ND suppression and verify L2/L3 VNI health systematically via vtysh.
---
# EVPN Operations & Triage

## Verification Checklist
- Enable `advertise-all-vni` and bridge **ARP/ND suppression** on leaf VTEPs so Type-2 MAC/IP routes answer ARP locally without flooding BUM traffic across the VXLAN underlay.
- Triage reachability systematically from underlay up: `show bgp summary` -> `show bgp l2vpn evpn summary` -> `show evpn vni` -> `show evpn mac vni <id>` -> `show ip route vrf <vrf>`.
- Protect TCP port 179 and BFD UDP 3784/4784 with Control-Plane Policing (CoPP) and TTL security (`ttl-security hops 1` on directly connected eBGP links).
