# YugabyteDB DocDB Tablet Splitting, Multi-Region Raft Placement & YSQL Query Tuning Knowledge Pack

Original Apache-2.0 engineering runbook covering YugabyteDB preferred leader placement, DocDB tablet splitting thresholds, and YSQL batched nested-loop execution.

## Included Skills
- `geo-placement-and-preferred-leaders` - Multi-Zone Placement Policy & Preferred Raft Leader Locality
- `docdb-tablet-splitting-and-compaction` - DocDB Tablet Splitting & LSM Compaction Guardrails
- `ysql-batched-execution-and-indexes` - YSQL Distributed RPC Reduction & Covering Index Design

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 32a10e2c9fd06209bfe049830ef24afa0a586039d499e1fc6a09a770c7d78310`)
- Verified `stateRoot`: `sha256-830f504660eb157678bb5f1be28d43bcbf76907c84e145d82e859f67e4d19e87`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/yugabytedb-raft-tablet-splitting-pack/build.mjs
node examples/yugabytedb-raft-tablet-splitting-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
