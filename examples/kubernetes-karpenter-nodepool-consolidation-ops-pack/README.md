# CNCF Karpenter Just-in-Time Kubernetes Node Provisioning, Spot Consolidation & Drift Pack

Original Apache-2.0 engineering runbook covering Karpenter NodePool/EC2NodeClass sizing, Spot interruption handling, disruption budgets, and safe AMI drift upgrades.

## Included Skills
- `nodepool-diversification-and-spot-fallback` - Multi-Family Spot Diversification & Interruption Queues
- `consolidation-budgets-and-do-not-disrupt` - Disruption Budgets, Consolidation Policies & Do-Not-Disrupt
- `ami-drift-and-resource-limits` - Controlled AMI Drift Upgrades & Cluster CPU/Memory Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: aa5987556cf242c600c251755f01eb3ca892403c09c614b62e241ee66b06a287`)
- Verified `stateRoot`: `sha256-992d0d2aa8111a82bebf226a45918e61b4242480f572712e8818553db4346097`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-karpenter-nodepool-consolidation-ops-pack/build.mjs
node examples/kubernetes-karpenter-nodepool-consolidation-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
