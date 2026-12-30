# KubeRay Operator RayCluster Autoscaling, Ephemeral RayJob Lifecycles & Head-Node HA Knowledge Pack

Original Apache-2.0 engineering runbook covering KubeRay RayCluster head/worker separation, RayJob shutdownAfterJobFinishes cleanup, GCS Redis HA, and GPU Spot pools.

## Included Skills
- `head-worker-isolation-and-num-cpus-zero` - KubeRay Head-Node Isolation & Zero-Workload Guardrails
- `ephemeral-rayjobs-and-ttl-cleanup` - Ephemeral RayJob Lifecycles & Zero-Idle GPU Cleanup
- `gcs-fault-tolerance-and-observability` - External Redis GCS Fault Tolerance & Ray Metrics Wiring

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b43a886ba386d7ae5a44de8bd3e169708c5bf75b7335c3f2d104ffd49b729a8d`)
- Verified `stateRoot`: `sha256-5da61d28fa0662c15382a7401dd9ec4b22095624c761dc7619a5777ffb73126c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kuberay-operator-raycluster-rayjob-pack/build.mjs
node examples/kuberay-operator-raycluster-rayjob-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
