# Restate Durable Execution, Virtual Objects, Journaling Determinism & Idempotency Knowledge Pack

Original Apache-2.0 engineering runbook covering Restate journaled side effects, keyed Virtual Objects for single-writer state, awakeables, and safe handler version upgrades.

## Included Skills
- `deterministic-ctx-run-and-side-effects` - Deterministic Replay & ctx.run Side-Effect Journaling
- `virtual-objects-and-awakeables` - Keyed Virtual Objects & Durable Webhook Awakeables
- `immutable-deployments-and-version-draining` - Immutable Deployment Revisions & Zero-Breakage Journal Draining

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c275634529a51c87abe687691b44a9a4586e1247695a732df9d6a44fbdd33648`)
- Verified `stateRoot`: `sha256-39453532dc7e61117ef931a13f03b0312a7a8d2e1f8e6c742967bd782ac416cc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/restate-durable-execution-workflows-pack/build.mjs
node examples/restate-durable-execution-workflows-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
