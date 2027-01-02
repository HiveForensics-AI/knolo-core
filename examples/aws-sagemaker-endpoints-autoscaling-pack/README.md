# AWS SageMaker Inference Endpoints, Multi-Model Containers & Target-Tracking Scaling Knowledge Pack

Production ML serving on AWS SageMaker covering real-time vs async vs serverless endpoints, model-invocation autoscaling, Model Monitor drift, and blue/green traffic shifts.

## Included Skills
- `sagemaker-endpoint-types-and-autoscaling` - Real-Time vs Async vs Serverless Endpoints & Safe Target-Tracking Scaling Policies
- `sagemaker-blue-green-canary-and-alarms` - Linear/Canary Blue-Green Deployments, Auto-Rollback Alarms & Model Registry Lineage
- `sagemaker-vpc-isolation-and-cost-hygiene` - Private VPC Endpoints, Stopping Idle Studio/Notebooks & Multi-Model Endpoint Consolidation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1db546577f65cf247ad72c097135f5c5173f2c8311f0e8f000b338b909ef4285`)
- Verified `stateRoot`: `sha256-eea95c836b6b9bf962e108cd84446300baa30b4c6ba6ee354257105f3100a9ee`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-sagemaker-endpoints-autoscaling-pack/build.mjs
node examples/aws-sagemaker-endpoints-autoscaling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
