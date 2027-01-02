# Progressive Delivery Canary Gates, Feature Flag Hygiene & Rollback Safety Knowledge Pack

Apache-2.0 release engineering pack for automated canary metric gates, expand-and-contract schema rollouts, feature flag lifecycle cleanup, and instant rollback drills.

## Included Skills
- `cicd-expand-contract-rollbacks` - Backward-Compatible ExpandContractMigration & Instant Artifact Rollback
- `cicd-canary-automated-analysis` - Automated Canary Traffic Steps, Baseline Comparison & Abort Criteria
- `cicd-feature-flag-hygiene` - Feature Flag Ownership, Expiry Budgets & Kill-Switch Testing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2c9a7d6d53b2a5ff70f85ab41e2d231d5425f346145589a15b199aefe3811fbb`)
- Verified `stateRoot`: `sha256-f1b71b605505cc6f35c6e9922802ebdf533e116812d030ce5134224fcfd12b69`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ci-cd-canary-feature-flags-rollback-pack/build.mjs
node examples/ci-cd-canary-feature-flags-rollback-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
