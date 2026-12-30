# KServe Kubernetes InferenceService ServingRuntimes, Canary Traffic Splitting & Scale-to-Zero Knowledge Pack

Original Apache-2.0 engineering runbook covering KServe RawDeployment vs Knative Serverless modes, ModelMesh/ClusterServingRuntime pinning, and canary rollouts.

## Included Skills
- `raw-deployment-vs-serverless-selection` - KServe Deployment Mode Selection: RawDeployment vs Serverless
- `storage-initializer-and-modelcar-caching` - OCI Modelcars, Storage Initializer & Fast Model Startup
- `canary-traffic-percent-and-inference-graphs` - Progressive Canary Rollouts & Standardized v2 Protocol Contracts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0bd7c2cd3465fa1e0156d053399f759634e4d8616171aeb966464e9a19252ee2`)
- Verified `stateRoot`: `sha256-be7827ee5df6c9d723e6f2ba659a251951dbea2c24a6294240e76df688bf5716`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kserve-inferenceservice-canary-autoscaling-pack/build.mjs
node examples/kserve-inferenceservice-canary-autoscaling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
