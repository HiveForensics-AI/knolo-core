# ZenML Portable MLOps Stacks, Artifact Materializers & Model Control Plane Governance Knowledge Pack

Original Apache-2.0 engineering runbook covering ZenML stack switching across local and Kubernetes/Vertex/SageMaker orchestrators, custom materializers, and cache versioning.

## Included Skills
- `portable-stacks-and-service-connectors` - Portable MLOps Stacks & Short-Lived Service Connectors
- `typed-materializers-and-step-caching` - Typed Artifact Materializers & Deterministic Cache Control
- `model-control-plane-and-docker-settings` - Model Promotion Stages & Pinned Pipeline DockerSettings

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 481663981c45cc654ddefd8cc9f2fbca4b3f0ae088ea072ad153641dca5c4f36`)
- Verified `stateRoot`: `sha256-4a00ad33917cdb879cc9b1c2659d52c7ceed685fcfa9635573c2633be0261530`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zenml-mlops-stack-artifact-lineage-pack/build.mjs
node examples/zenml-mlops-stack-artifact-lineage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
