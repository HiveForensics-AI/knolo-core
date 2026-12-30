# CNCF Score Workload Specification, Compose/Kubernetes Provisioners & Environment-Agnostic Deploys Knowledge Pack

Original Apache-2.0 engineering runbook covering CNCF Score score.yaml workload contracts, score-compose local parity, score-k8s production hydration, and resource provisioners.

## Included Skills
- `single-source-score-yaml-workload-spec` - Single-Source score.yaml Contracts & Abstract Resource Dependencies
- `local-score-compose-and-prod-score-k8s-parity` - Local score-compose & Production score-k8s Provisioner Parity
- `gitops-hydration-and-provisioner-versioning` - Pinned Provisioner Packs & Auditable GitOps Hydration

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 571de6b29da1a2d483b4b8879d297f9bf4207651f41350554b5cf34451c41a43`)
- Verified `stateRoot`: `sha256-ac49cbd2efc58b5b63057b6a2b0b5a628106b8c9922e574961f7a93bd3dac6c9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/score-spec-workload-portability-pack/build.mjs
node examples/score-spec-workload-portability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
