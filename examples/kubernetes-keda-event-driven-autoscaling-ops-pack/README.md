# CNCF KEDA Event-Driven Kubernetes Autoscaling, Scale-to-Zero, TriggerAuth & HPA Safety Pack

Original Apache-2.0 engineering runbook covering KEDA ScaledObject cooldown tuning, TriggerAuthentication Vault/IRSA creds, Kafka/SQS lag scalers, and fallback safety.

## Included Skills
- `scaledobject-cooldown-and-fallback-safety` - ScaledObject Cooldown, Stabilization & Fallback Replicas
- `triggerauthentication-and-zero-plaintext` - TriggerAuthentication with Workload Identity / Secret Refs
- `scaledjob-for-long-workers-and-metrics` - ScaledJob for Long-Running Tasks & KEDA Operator Metrics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9450c1f76d5b1486a7b6c493d9ed5ba2da713edd2ed56b46b8facb4bf7f92cce`)
- Verified `stateRoot`: `sha256-ea6ec44a680b993bfc73add786bbf87047494f25ca5c2e41a1be389f470e8bac`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-keda-event-driven-autoscaling-ops-pack/build.mjs
node examples/kubernetes-keda-event-driven-autoscaling-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
