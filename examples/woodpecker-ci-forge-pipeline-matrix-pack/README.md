# Woodpecker CI Container Pipelines, Matrix Builds & Self-Hosted Agent Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering Woodpecker CI workflow DAG triggers, rootless Docker/Kubernetes agent isolation, and scoped secret governance.

## Included Skills
- `workflow-dag-and-path-filters` - Monorepo Workflow Splitting & Path-Filtered DAG Execution
- `agent-isolation-and-secret-scoping` - Image-Scoped Secrets & Pull-Request Runner Isolation
- `matrix-builds-and-cache-hygiene` - Deterministic Matrix Builds & Ephemeral Workspace Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 62a7f11c2044a9540f4fb9db6b4abd5462ce236a1081968112ad45eb6c07f1aa`)
- Verified `stateRoot`: `sha256-81e5d32ef4b9f6ee8d1a05ec55d66d3f6d0cad961f5dc146bb52b14dc8452110`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/woodpecker-ci-forge-pipeline-matrix-pack/build.mjs
node examples/woodpecker-ci-forge-pipeline-matrix-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
