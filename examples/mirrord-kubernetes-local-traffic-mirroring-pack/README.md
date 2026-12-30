# MetalBear mirrord Local-to-Kubernetes Traffic Mirroring, Safe Stealing & Policy Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering mirrord non-destructive traffic mirroring, filtered HTTP stealing, read-only FS/DB safety, and cluster Operator policies.

## Included Skills
- `mirror-vs-filtered-steal-safety` - Safe Traffic Mirroring vs Filtered Header Stealing
- `fs-and-outgoing-network-isolation` - Read-Only Remote FS & Outgoing Side-Effect Guardrails
- `operator-policies-and-versioned-configs` - Versioned mirrord.json Configs & Cluster Operator Governance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b559b44bf3a7b5f5d97fb37942ee81aa6e252a03fc48b4f4dff13e2060812588`)
- Verified `stateRoot`: `sha256-8b68b61d7935c7b4d85a33dcaa5e080aa99dd0808812321665da96256c33c138`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mirrord-kubernetes-local-traffic-mirroring-pack/build.mjs
node examples/mirrord-kubernetes-local-traffic-mirroring-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
