# Dolt Git-Style SQL Branching, Three-Way Cell Merges & Replicated Server Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Dolt branch-per-pipeline ingestion, deterministic cell-level conflict resolution, and sql-server standby replication.

## Included Skills
- `branch-isolated-etl-and-diff-gates` - Branch-Isolated Data Pipelines & SQL Diff Quality Gates
- `three-way-cell-merge-and-conflict-resolution` - Deterministic Cell-Level Merge Conflict Handling
- `sql-server-gc-and-standby-replication` - Prolly-Tree Garbage Collection & Standby Replication Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0693ab2148165de7f610fa37c486c6986048f59224d9b65135853bb151daac30`)
- Verified `stateRoot`: `sha256-cc920a8ccd35c8923846191c43f5a88f82fadd53e4f6be0f79cdc236f4e5c7e7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dolt-versioned-sql-branching-pack/build.mjs
node examples/dolt-versioned-sql-branching-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
