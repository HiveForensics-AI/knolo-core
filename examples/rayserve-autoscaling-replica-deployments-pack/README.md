# Ray Serve Distributed Model Composition, Replica Autoscaling & Zero-Downtime Rollouts Knowledge Pack

Original Apache-2.0 engineering runbook covering Ray Serve KubeRay HA head recovery, target_ongoing_requests autoscaling, fractional GPU scheduling, and graceful shutdown.

## Included Skills
- `autoscaling-config-and-ongoing-requests` - Ray Serve Queue-Based Autoscaling & Backpressure Tuning
- `kuberay-gcs-ft-and-graceful-rollouts` - KubeRay GCS Fault Tolerance & Blue-Green Serve Rollouts
- `deployment-composition-and-resource-isolation` - Heterogeneous Deployment Graphs & Fractional Resource Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: efe8a2df6c3449fc82199a2c54cde7fcf4f84158484f4865a60053ba73139247`)
- Verified `stateRoot`: `sha256-4ead1b79c28ca70a62abc710c511cd9a8ed2098c98160d79e4d0cb6e1e9a97fb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rayserve-autoscaling-replica-deployments-pack/build.mjs
node examples/rayserve-autoscaling-replica-deployments-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
