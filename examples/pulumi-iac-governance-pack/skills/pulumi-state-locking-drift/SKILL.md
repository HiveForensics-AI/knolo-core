# Pulumi Stack State Backends, Locking & Drift Detection

## Operational Rules
- Store production stack state in a versioned, encrypted remote backend (Pulumi Cloud or S3/GCS with locking enabled) rather than local filesystem state so concurrent CI pipelines cannot corrupt checkpoints.
- Run `pulumi preview --diff` on every pull request and archive the exact plan JSON (`--save-plan`) so `pulumi up --plan` applies only reviewed changes.
- Schedule non-mutating `pulumi refresh --expect-no-changes` drift checks in CI to surface out-of-band console edits before they break emergency deployments.
- Protect critical stateful resources (databases, KMS keys, S3 buckets) with `{ protect: true }` and explicit `aliases` when refactoring resource names or parent components.

## Verification Checklist
- Confirm every production stack enables backend encryption and object versioning.
- Verify `pulumi stack export` contains zero plaintext secrets before archiving backup snapshots.\n