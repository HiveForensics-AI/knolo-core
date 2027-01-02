# MetalLB Bare-Metal LoadBalancing: BGP vs L2 ARP Failover & IPAddressPool Scoping Knowledge Pack

Bare-metal Kubernetes networking standards for MetalLB FRR-mode BGP ECMP vs Layer-2 ARP/NDP tradeoffs, externalTrafficPolicy Local, and namespace IP pool isolation.

## Included Skills
- `metallb-bgp-ecmp-vs-layer2-tradeoffs` - Choosing FRR BGP ECMP Over L2 Single-Node Bottlenecks & BFD Fast Failover
- `metallb-ip-pool-scoping-and-namespace-isolation` - Namespace-Scoped IPAddressPools, autoAssign:false Public Pools & Avoiding Overlap
- `metallb-external-traffic-policy-local` - externalTrafficPolicy: Local for Real Client IP, BGP Route Symmetry & Speaker Health

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 597bef24493cf6f2e656475d393c4ae84eeca5383e787274464d59ad9a3495a6`)
- Verified `stateRoot`: `sha256-af9a1fbf6d4c5ee16b071c9ced307e143371df1a62dd8a9415aa1002d5ee5fa6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/metallb-bgp-l2-baremetal-k8s-pack/build.mjs
node examples/metallb-bgp-l2-baremetal-k8s-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
