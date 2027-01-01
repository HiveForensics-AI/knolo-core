# FRRouting (FRR) & MetalLB BGP ECMP Load Balancing, BFD & Route-Map Pack

Original Apache-2.0 engineering runbook covering FRR/MetalLB BGP peer sessions, BFD sub-second failover, externalTrafficPolicy Local, and strict prefix-list filters.

## Included Skills
- `bgp-bfd-and-prefix-filtering` - BGP Peering with BFD Fast Failover & Strict Prefix-Lists
- `external-traffic-policy-local-and-ecmp` - externalTrafficPolicy: Local & Resilient ECMP Hashing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a28c7989979b92d28b019820eee713a530b7701511dbd05c0c6b4b560d5aa999`)
- Verified `stateRoot`: `sha256-f7e9688f42abb0a4ccde1837471c1a8bcef8ce44c45fe93263a3d9dd1859565e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bgp-frr-metallb-ecmp-kubernetes-ingress-pack/build.mjs
node examples/bgp-frr-metallb-ecmp-kubernetes-ingress-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
