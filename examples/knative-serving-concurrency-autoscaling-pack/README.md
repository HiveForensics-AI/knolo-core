# Knative Serving Concurrency Autoscaling, Activator Buffering & Revision Rollouts Knowledge Pack

Original Apache-2.0 engineering runbook covering Knative Serving KPA target concurrency, Activator zero-to-one cold-start buffering, and gradual traffic-splitting revisions.

## Included Skills
- `kpa-concurrency-and-panic-window` - Knative KPA Concurrency Targets & Panic-Mode Stabilization
- `activator-buffering-and-scale-to-zero` - Activator Path Buffering & Zero-to-One Cold-Start Guardrails
- `revision-traffic-splitting-and-gc` - Tagged Revision Canaries & Safe Rollback Garbage Collection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: beb5c23f6d237b34fd8f8462e3e4f042f7dbdd917c43ed4628d2de60dba1200c`)
- Verified `stateRoot`: `sha256-4c0d31a23c0c623be49c3538e22800fbd6dc3e713bcae5ba10a399c08e5f6ccb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/knative-serving-concurrency-autoscaling-pack/build.mjs
node examples/knative-serving-concurrency-autoscaling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
