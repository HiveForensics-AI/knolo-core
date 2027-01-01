# Kubernetes FinOps Rightsizing, VPA Recommendations, Spot Fallback & Egress Control Pack

Original Apache-2.0 engineering runbook covering Kubernetes CPU/memory request rightsizing, cross-AZ NAT/egress cost audits, Spot+On-Demand pools, and idle PVC cleanup.

## Included Skills
- `workload-rightsizing-and-spot-fallback` - VPA Off-Mode Rightsizing & Spot-to-On-Demand Karpenter Fallback
- `cross-az-egress-and-orphan-volume-hygiene` - Topology-Aware Routing for Cross-AZ Egress & Orphaned Disk Cleanup

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6696f35c9f5d7f99b5c2abc925f93fc844c2df54ac48721389e7570eaf588e34`)
- Verified `stateRoot`: `sha256-b6c52f7a5011886cf01f27a852fb0f5dea09cdc380d88432073ec431fac02be0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/finops-kubernetes-kubecost-spot-rightsizing-pack/build.mjs
node examples/finops-kubernetes-kubecost-spot-rightsizing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
