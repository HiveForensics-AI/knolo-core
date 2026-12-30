# CNCF cdk8s Strongly-Typed Kubernetes Manifest Synthesis, Construct Libraries & GitOps Diffs Knowledge Pack

Original Apache-2.0 engineering runbook covering cdk8s TypeScript/Python/Go constructs, CRD typed imports, deterministic YAML synthesis, and ArgoCD/Flux GitOps integration.

## Included Skills
- `reusable-constructs-and-crd-imports` - Reusable Platform Constructs & Typed CRD Bindings
- `deterministic-synthesis-and-snapshot-tests` - Deterministic Synthesis & Construct Unit/Snapshot Testing
- `gitops-hydration-and-drift-checks` - GitOps Manifest Hydration & Zero-Drift CI Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 697df08913d9af93cb324378ad0c1ae25643fc9b1b4c07977852dd3a804d3aee`)
- Verified `stateRoot`: `sha256-d3fe29a74a28af4806d7e3b959964b8e09dafd50cd631eb2d000c5d25f3e77cd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cdk8s-typed-kubernetes-synthesis-pack/build.mjs
node examples/cdk8s-typed-kubernetes-synthesis-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
