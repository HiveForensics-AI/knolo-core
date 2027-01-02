# Heroku Dyno Preboot, Release-Phase Migrations & PgBouncer Pooling Knowledge Pack

Original Apache-2.0 engineering runbook covering Heroku Preboot zero-downtime cutovers, release-phase schema migrations, PgBouncer connection pooling, and H12/R14 mitigation.

## Included Skills
- `preboot-and-release-phase-safety` - Heroku Preboot Cutovers, Release Phase & SIGTERM Drain
- `pgbouncer-and-connection-limits` - Heroku Postgres PgBouncer Transaction Pooling & SSL Verification
- `h12-request-timeout-and-r14-memory` - Eliminating H12 30s Router Timeouts & R14 Memory Quota Swapping

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 59d2583cc66ea5b0a35b153be5481a5c4c7eebe167f61b397f58f4e6fdcc8b4d`)
- Verified `stateRoot`: `sha256-7cbe70f204dd4128d3ca1bcd1bea6f76e53ef26db4340733e692197bfb76f4e8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/heroku-dynos-pgbouncer-release-phase-pack/build.mjs
node examples/heroku-dynos-pgbouncer-release-phase-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
