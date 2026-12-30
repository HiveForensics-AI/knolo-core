# Uptrace OpenTelemetry Tracing/Metrics Storage, ClickHouse Sharding & Alert Monitor Rules Knowledge Pack

Original Apache-2.0 engineering runbook covering Uptrace OTLP ingestion sizing, PostgreSQL metadata + ClickHouse span retention, and structured alert monitor templates.

## Included Skills
- `otlp-batching-and-project-dsn-isolation` - Project DSN Isolation & Compressed OTLP gRPC Ingestion
- `clickhouse-retention-and-postgres-metadata` - Dual-Store Reliability: PostgreSQL Metadata & ClickHouse TTLs
- `uql-monitors-and-noise-suppression` - Signal-Focused UQL Monitors & Incident Noise Suppression

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7e344dac4d02d852d202000531340db4741e7cd54e5936ab595f75073e97361a`)
- Verified `stateRoot`: `sha256-151d11fb1266c6202beca4901ca8f3913c66369e34815ae46740eb8d638fe437`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/uptrace-otel-clickhouse-tracing-pack/build.mjs
node examples/uptrace-otel-clickhouse-tracing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
