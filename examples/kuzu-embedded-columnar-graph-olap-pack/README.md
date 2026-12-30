# Kuzu Embedded Columnar Graph Database, Bulk COPY Pipelines & Vector/FTS Analytical Queries Knowledge Pack

Original Apache-2.0 engineering runbook covering Kuzu strict property-graph schemas, multi-threaded Parquet/CSV COPY loading, buffer-pool sizing, and read-only multi-process concurrency.

## Included Skills
- `strict-schema-and-parquet-copy-loading` - Strict Property-Graph Schemas & Parallel Parquet Bulk Loading
- `buffer-pool-and-out-of-core-spilling` - Buffer-Pool Sizing & Out-of-Core Graph Query Stability
- `readonly-concurrency-and-hybrid-extensions` - Read-Only Concurrency Boundaries & Vector/FTS Extensions

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 352e867c7c87aa4614048cc128a79366bd5bf63b7fdf513591361848cde2018d`)
- Verified `stateRoot`: `sha256-0172d13ff00708b1864f24c27551a65ab5b53b17d7f1caea2caf8d994e923236`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kuzu-embedded-columnar-graph-olap-pack/build.mjs
node examples/kuzu-embedded-columnar-graph-olap-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
