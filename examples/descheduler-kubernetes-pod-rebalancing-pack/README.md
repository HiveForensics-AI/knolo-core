# Kubernetes Descheduler Pod Eviction Policies, Topology Spread Rebalancing & PDB Safety Knowledge Pack

Original Apache-2.0 engineering runbook covering Kubernetes Descheduler LowNodeUtilization, RemoveDuplicates, and PodTopologySpread eviction strategies with PDB guardrails.

## Included Skills
- `low-node-utilization-and-hysteresis` - LowNodeUtilization Hysteresis & Anti-Thrashing Thresholds
- `pdb-protection-and-eviction-caps` - PodDisruptionBudget Guardrails & Eviction Blast-Radius Caps
- `karpenter-autoscaler-coordination` - Coordinating Descheduler with Cluster Autoscaler & Karpenter

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 69a63c19735b2d39bec638b264814a7cfb89b23f4674aeb3189ccae45885e238`)
- Verified `stateRoot`: `sha256-40f905c9f193c6a23a91b9b481b583ee4cb98056e24f557c9e9d3337074e3469`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/descheduler-kubernetes-pod-rebalancing-pack/build.mjs
node examples/descheduler-kubernetes-pod-rebalancing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
