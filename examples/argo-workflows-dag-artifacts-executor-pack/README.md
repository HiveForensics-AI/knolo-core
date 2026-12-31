# Argo Workflows DAG Orchestration, Emissary Executor, S3 Artifact Passing & Controller Scaling Knowledge Pack

Original Apache-2.0 engineering runbook covering Argo Workflows DAG/Steps fan-out, Emissary container runtime compatibility, S3 artifact lifecycle, and workflow archiving.

## Included Skills
- `emissary-executor-and-pod-gc-budgets` - Emissary Executor, Parallelism Caps & PodGC Hygiene
- `s3-artifact-repository-and-archive-ttl` - S3 Artifact Passing, Checksums & Automatic Lifecycle Expiry
- `cronworkflow-concurrency-and-rbac-isolation` - CronWorkflow Concurrency Guards & Per-Namespace RBAC

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 528c32adc8dcaa3b3820a55f3b6af99d7634bd1f179550402b2fc2db4a41fa0b`)
- Verified `stateRoot`: `sha256-180302a2d73e4993d661e7add264da129f3adde47ce17e49b25ea8b059ca5502`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/argo-workflows-dag-artifacts-executor-pack/build.mjs
node examples/argo-workflows-dag-artifacts-executor-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
