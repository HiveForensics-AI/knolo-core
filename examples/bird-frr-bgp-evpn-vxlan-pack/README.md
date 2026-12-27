# FRRouting (FRR) BGP-EVPN VXLAN Fabrics, Route Reflectors & Graceful Restart Knowledge Pack

Data-center L3/EVPN routing operations for FRR/BIRD BGP-EVPN VXLAN fabrics, prefix-list filtering, BFD fast failover, and atomic config reloads.

## Included Skills
- `frr-bgp-evpn-vxlan-fabric-hygiene` - BGP-EVPN Underlay/Overlay Separation, MTU Overhead & Anycast Gateway
- `frr-bfd-graceful-restart-and-timers` - BFD Sub-Second Failure Detection, BGP Graceful Restart & Max-Prefix Caps
- `frr-vtysh-diagnostics-and-arp-suppression` - ARP/ND Suppression, vtysh Verification Commands & Control-Plane Policing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 365714935637decefd37ef2ee98be9c34538715dae0946eba311a4013d57c6e9`)
- Verified `stateRoot`: `sha256-18cb8ee624f2a0f2a61f1af845135ad3fc9efd33c8563034ff2945ab8f316833`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bird-frr-bgp-evpn-vxlan-pack/build.mjs
node examples/bird-frr-bgp-evpn-vxlan-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
