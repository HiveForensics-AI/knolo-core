# PlanetScale Non-Blocking Deploy Requests, Safe Schema Reverts & Query Insights Knowledge Pack

MySQL/Vitess database workflow engineering on PlanetScale covering online VReplication Deploy Requests, foreign-key/sharding tradeoffs, and Query Insights index tuning.

## Included Skills
- `planetscale-deploy-requests-and-reverts` - Protected Production Branches, Non-Blocking Deploy Requests & Schema Revert Safety
- `planetscale-query-insights-and-indexes` - Query Insights Rows-Read-to-Returned Ratio, Index Tuning & Read-Only Replica Routing
- `planetscale-passwords-sharding-and-backups` - Branch-Scoped Passwords, Vitess VSchema Shard Keys & Automated Scheduled Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b199eed82e643c3c00c1c8e3c4a47ce6f8acc0a2f1d0fc43b8e9c55de8273590`)
- Verified `stateRoot`: `sha256-b6f161f3528ac735671e5e0605b8d49cbac24aac6a1462dec7f76f9484fa4734`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/planetscale-vitess-deploy-requests-pack/build.mjs
node examples/planetscale-vitess-deploy-requests-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
