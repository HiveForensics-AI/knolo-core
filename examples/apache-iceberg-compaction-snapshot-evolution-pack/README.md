# Apache Iceberg Lakehouse Compaction, Snapshot Expiration & Schema Evolution Pack

Original Apache-2.0 engineering runbook covering Iceberg hidden partitioning, Z-order/sort compaction, manifest rewrite, and safe column evolution.

## Included Skills
- `compaction-and-manifest-rewriting` - Small-File Compaction & Manifest File Consolidation
- `hidden-partitioning-and-catalog-locking` - Hidden Partitioning & Atomic Catalog Commit Locking

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 82d404a4899d155d53db535ac1dce56c7968743fe2ee2f9619f27bb17907f052`)
- Verified `stateRoot`: `sha256-25d63aace16c0253576bf82461b1f1ba1022f7a6fcc4202c517a5859e2248e15`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-iceberg-compaction-snapshot-evolution-pack/build.mjs
node examples/apache-iceberg-compaction-snapshot-evolution-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
