# PureLB Cloud-Native Kubernetes Service LoadBalancer, Linux Routing Integration & Dual-Stack IPAM Knowledge Pack

Original Apache-2.0 engineering runbook covering PureLB ServiceGroup local/virtual IP pools, FRR/BIRD BGP integration, kube-lb0 dummy interfaces, and externalTrafficPolicy.

## Included Skills
- `servicegroup-local-vs-virtual-pools` - PureLB ServiceGroup IPAM & Local vs Virtual Pool Separation
- `linux-frr-bgp-and-ecmp-integration` - Native Linux Routing, FRR/BIRD BGP & ECMP Failover
- `ip-sharing-and-netbox-ipam-sync` - Controlled VIP Sharing & External NetBox IPAM Governance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 10746d114ab8479d098b406f31059ccb50e7bf710d148e21cb8134774ed84ac4`)
- Verified `stateRoot`: `sha256-7abd260a1b3b90b98037038d53fb12f797155679113afecb02b69815354e447c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/purelb-kubernetes-linux-service-lb-pack/build.mjs
node examples/purelb-kubernetes-linux-service-lb-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
