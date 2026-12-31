# SQLMesh Virtual Data Environments, Column-Level Lineage, Incremental Intervals & CI/CD Data Plans Pack

Original Apache-2.0 engineering runbook covering SQLMesh Virtual Data Environments (zero-copy dev/prod promotion), incremental-by-time-range backfills, SQL audits, and state DB hygiene.

## Included Skills
- `virtual-data-environments-and-zero-copy-promotion` - Virtual Data Environments & Fingerprinted Zero-Copy Promotion
- `incremental-time-range-and-state-sync-db` - Incremental Interval Tracking & Dedicated State Sync DB
- `blocking-audits-unit-tests-and-janitor-cleanup` - SQL Unit Tests, Blocking Audits & Automated Janitor Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0ade13c35edcd6e51f338ac44a1c0d7d7fd7a4b45ba71b9351fab276f396f5d4`)
- Verified `stateRoot`: `sha256-b2d21516720ff5fcde7fd550086f40887446a57f6054912aec295e936d92dd42`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sqlmesh-column-lineage-virtual-data-envs-pack/build.mjs
node examples/sqlmesh-column-lineage-virtual-data-envs-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
