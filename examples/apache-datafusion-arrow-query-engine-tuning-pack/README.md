# Apache DataFusion Arrow Query Engine, Parquet Pushdown, Spill-to-Disk Memory Pools & Custom UDFs Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache DataFusion Parquet pruning/late materialization, FairSpillPool memory budgets, ObjectStore S3 prefetching, and vectorized Rust UDFs.

## Included Skills
- `parquet-pruning-and-late-materialization` - Parquet Pruning, Pushdown Filters & Late Materialization
- `fair-spill-pool-and-partition-concurrency` - FairSpillPool Memory Budgets & Spill-to-Disk Safety
- `vectorized-arrow-udfs-and-objectstore-caching` - Vectorized Arrow UDFs & Parquet Footer Metadata Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cce28a9b679049e2afeb6e775f85de3afdf4b2463af1ed369fb23b3acd515ce8`)
- Verified `stateRoot`: `sha256-84207d7b8bae089dd7d999ea69da7141105a1138e88d6a10a178dad11528ccb1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-datafusion-arrow-query-engine-tuning-pack/build.mjs
node examples/apache-datafusion-arrow-query-engine-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
