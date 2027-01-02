# Apache Iceberg Table Format, Compaction & Catalog Governance Knowledge Pack

Apache-2.0 engineering reference pack for Apache Iceberg hidden partitioning, snapshot expiration, rewrite_data_files compaction, and atomic catalog commits.

## Included Skills
- `iceberg-snapshots-compaction` - Apache Iceberg SnapshotExpiration, Compaction & Orphan Cleanup
- `iceberg-hidden-partition-evolution` - Apache Iceberg Hidden Partitioning & Safe Schema Evolution
- `iceberg-catalog-concurrency` - Apache Iceberg Atomic Catalog Commits & Row-Level Deletes

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ad56d72532a1d89a7b37a1383d1b129cb005030a391546e998f0cb4f22ad5a8a`)
- Verified `stateRoot`: `sha256-75c731208a33da4efa96e94223cc0c3f29f7bd907e97e2a57ad89fc8f8a6453a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-iceberg-compaction-catalog-pack/build.mjs
node examples/apache-iceberg-compaction-catalog-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
