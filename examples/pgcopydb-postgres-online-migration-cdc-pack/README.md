# pgcopydb High-Speed PostgreSQL Major Upgrades & Cloud Migrations, Parallel Copy & Logical CDC Follow Pack

Original Apache-2.0 engineering runbook covering pgcopydb parallel table/index copy, --follow logical replication catch-up, sequence syncing, and low-downtime cutover drills.

## Included Skills
- `parallel-table-index-copy-and-split-tables` - Parallel Copy Concurrency & Large-Table Range Splitting
- `logical-cdc-follow-and-sequence-cutover` - Logical CDC Follow Mode & Zero-Drift Sequence Cutover
- `wal-slot-safety-and-row-checksum-verification` - Source WAL Safety & Pre-Cutover Parity Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d8658d8743ef9770210356addc50c906fb1ca77696f276fed093d55a6c1f1c56`)
- Verified `stateRoot`: `sha256-2a586937627d3de1b427780d4cd9db8da16b4f854ec71a2126a3ac597493326d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgcopydb-postgres-online-migration-cdc-pack/build.mjs
node examples/pgcopydb-postgres-online-migration-cdc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
