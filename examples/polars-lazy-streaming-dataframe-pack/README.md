# Polars LazyFrame Predicate Pushdown, Streaming Engine & Arrow Zero-Copy Memory Knowledge Pack

High-performance data engineering patterns for Polars LazyFrame query optimization, out-of-core streaming execution, and zero-copy Arrow interop.

## Included Skills
- `polars-lazyframe-pushdown-and-explain` - LazyFrame Predicate/Projection Pushdown & Query Plan Auditing
- `polars-streaming-engine-and-sink` - Out-of-Core Streaming Execution, sink_parquet & Memory Bounds
- `polars-arrow-zero-copy-and-types` - Apache Arrow Zero-Copy Interop, Categorical StringCache & Timezones

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9140e8db774556d4bf80643834bec1a505ab2d17cbd3daa9855b3f7b597fca89`)
- Verified `stateRoot`: `sha256-4ed3f5505cba7e0d7efc231fd553643f69f07af81d5a546c1c8ca22ce02e20f8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/polars-lazy-streaming-dataframe-pack/build.mjs
node examples/polars-lazy-streaming-dataframe-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
