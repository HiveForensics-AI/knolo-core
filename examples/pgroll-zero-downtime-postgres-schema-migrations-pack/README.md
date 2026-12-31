# pgroll Zero-Downtime PostgreSQL Schema Migrations, Dual-Version Views, Backfills & Safe Rollbacks Knowledge Pack

Original Apache-2.0 engineering runbook covering pgroll expand-and-contract migrations, versioned search_path views, batched trigger backfills, and instant rollback safety.

## Included Skills
- `expand-contract-versioned-views-and-search-path` - Dual-Version Schema Views & search_path Rollout Discipline
- `batched-backfills-and-lock-timeout-guards` - Lock-Timeout Protection & Batched Dual-Write Backfills
- `instant-rollback-and-ci-migration-validation` - Instant Canary Rollbacks & Automated Migration Validation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9fd686961b4a69629a1710e15d8bf432d8edbc08b484f70838cc28ae1d841537`)
- Verified `stateRoot`: `sha256-c8fe1d9422c1ea92c2c27508cb8defb080c860424ac7c94c1c571e8abc5558e6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgroll-zero-downtime-postgres-schema-migrations-pack/build.mjs
node examples/pgroll-zero-downtime-postgres-schema-migrations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
