# TimescaleDB Chunk Sizing, Native Columnar Compression & Continuous Aggregates Knowledge Pack

Operational best practices for TimescaleDB hypertable chunk intervals, segmentby/orderby compression policies, and real-time continuous aggregates.

## Included Skills
- `timescaledb-chunk-interval-and-indexes` - Hypertable Chunk Sizing, B-Tree Working Set & Retention Drops
- `timescaledb-native-compression-tuning` - Columnar Compression segmentby/orderby & Backfill Window Policies
- `timescaledb-continuous-aggregates-and-refresh` - Continuous Aggregates, Refresh Windows & Materialized-Only Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c661b23dbb0ed45439fea5f388a0537be649c3df9ee74b81fec7e1cf5020c9fc`)
- Verified `stateRoot`: `sha256-fd7f9281aaafdaed0a743d28e6400e38d076e35d539b82c60836bf09543b9ed1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/timescaledb-hypertables-compression-pack/build.mjs
node examples/timescaledb-hypertables-compression-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
