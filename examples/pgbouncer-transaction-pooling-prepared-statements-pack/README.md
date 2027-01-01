# PgBouncer Transaction Pooling, Prepared Statements & Connection Storm Pack

Original Apache-2.0 engineering runbook covering PgBouncer transaction pool sizing, protocol-level prepared statements, SCRAM auth_query, and pause/resume upgrades.

## Included Skills
- `transaction-pool-sizing-and-prepared-cache` - Transaction Pool Sizing & max_prepared_statements Tuning
- `scram-auth-query-and-zero-downtime-reload` - SCRAM-SHA-256 auth_query & Zero-Downtime Binary Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2fa6476645e05da9b7f06211cd65deaa084623a130e922738eda73e47a62784b`)
- Verified `stateRoot`: `sha256-8d2458110cbfc547ca14d35e3236f7a572397ab2ea3f0cda41b501dd9d6af2ae`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgbouncer-transaction-pooling-prepared-statements-pack/build.mjs
node examples/pgbouncer-transaction-pooling-prepared-statements-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
