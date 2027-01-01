# Ray Serve & KubeRay Cluster Autoscaling, Actor Isolation & GCS FT Pack

Original Apache-2.0 engineering runbook covering KubeRay GCS Redis fault tolerance, Ray Serve replica autoscaling, fractional GPU scheduling, and head-node sizing.

## Included Skills
- `gcs-fault-tolerance-and-head-isolation` - GCS External Redis Fault Tolerance & Head-Node Protection
- `serve-replica-autoscaling-and-graceful-drain` - Ray Serve Replica Autoscaling & Zero-Drop Rolling Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 930080cdf7865dba757da4ce5f9e23eb9664ed9d56527cb981f098d7deab4033`)
- Verified `stateRoot`: `sha256-7feced228674c3bccd58f7eb444045b34fc6b2f5deccdadf8ebd42ef8381e94b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ray-serve-kuberay-autoscaling-gpu-ops-pack/build.mjs
node examples/ray-serve-kuberay-autoscaling-gpu-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
