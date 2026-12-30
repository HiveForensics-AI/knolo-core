# vCluster Multi-Tenant Virtual Kubernetes Isolation, Syncer Policies & Host Security Knowledge Pack

Original Apache-2.0 engineering runbook covering vCluster control-plane isolation, host-cluster syncer mappings, NetworkPolicy and ResourceQuota guardrails, and sleep mode.

## Included Skills
- `isolated-mode-and-syncer-boundaries` - vCluster Isolation Mode & Minimal Host Syncer Scope
- `backing-store-and-ha-control-plane` - Virtual Control-Plane Backing Store & HA Sizing
- `ephemeral-preview-sleep-and-cleanup` - Idle Auto-Sleep & Leak-Free Tenant Teardown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7854f38f7249c5255c4a404b611e68effaaf7236110ac175afffba6c7382c298`)
- Verified `stateRoot`: `sha256-411c578586c2d806e1e5021017b22f6aae38fa3509cd937f5c45c36630ba4a33`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vcluster-multi-tenant-k8s-isolation-pack/build.mjs
node examples/vcluster-multi-tenant-k8s-isolation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
