# Flyte Strongly-Typed Kubernetes ML Workflows, Memoized Task Caching & Spot Recovery Knowledge Pack

Original Apache-2.0 engineering runbook covering Flyte task cache versioning, interruptible Spot/Preemptible retries, isolated domain quotas, and dynamic subworkflows.

## Included Skills
- `typed-interfaces-and-cache-versioning` - Strongly-Typed Contracts & Deterministic Task Memoization
- `interruptible-spot-retries-and-checkpoints` - Interruptible Spot Savings & Intra-Task Checkpoint Recovery
- `domain-isolation-and-deck-observability` - Multi-Domain Resource Quotas & IAM Execution Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e3384fc243e630f7b71287fa95d5b8b75ac371cc0a41b3df4ffb7cd8767905c7`)
- Verified `stateRoot`: `sha256-fc87845270d04989507c70f241445711f727ba4dd063d7cebc884f168652d472`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/flyte-typed-kubernetes-ml-workflows-pack/build.mjs
node examples/flyte-typed-kubernetes-ml-workflows-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
