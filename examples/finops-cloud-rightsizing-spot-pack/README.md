# Cloud FinOps Rightsizing, Spot Interruption & Egress Cost Control Knowledge Pack

Original Apache-2.0 engineering runbook covering Kubernetes/compute rightsizing, commitment coverage ratios, Spot/Preemptible graceful draining, and cross-AZ egress elimination.

## Included Skills
- `cost-allocation-and-rightsizing` - FinOps Cost Allocation Tagging & Compute Rightsizing
- `spot-diversification-and-commitments` - Spot Instance Diversification & Savings Plan Commitment Layering
- `cross-az-egress-and-nat-savings` - Cross-AZ Data Transfer, VPC Endpoints & Observability Spend Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 22d4b6bbae0170bbb2ce318870f7cabe35defeb3c83f297398dd9cd000b029a1`)
- Verified `stateRoot`: `sha256-c195ec04a201b6ad009fb19ad0ebc214e826b484c0720f4d53ba644f93d208d4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/finops-cloud-rightsizing-spot-pack/build.mjs
node examples/finops-cloud-rightsizing-spot-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
