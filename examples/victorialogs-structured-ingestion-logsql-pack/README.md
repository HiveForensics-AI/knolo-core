# VictoriaLogs Structured Log Ingestion, LogsQL Pipelining & Retention Sharding Knowledge Pack

Original Apache-2.0 engineering runbook covering VictoriaLogs stream-field selection, wide-event JSON ingestion over HTTP/OTLP, and fast LogsQL aggregation queries.

## Included Skills
- `stream-fields-cardinality-design` - VictoriaLogs Stream-Field Selection & High-Cardinality Safety
- `jsonline-otlp-ingestion-tuning` - High-Throughput JSONLine & OTLP Log Ingestion Pipelines
- `logsql-filtering-and-stats-pipelines` - Fast LogsQL Query Patterns & Streaming Incident Triage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6a4722efe7aa48cafcc10beaedfe1de72841c084f09639c88f114080eca85209`)
- Verified `stateRoot`: `sha256-1a40b3a5acd65d2b26e78958cae6b734c0f94887dcddedcbcad30addfcf10313`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/victorialogs-structured-ingestion-logsql-pack/build.mjs
node examples/victorialogs-structured-ingestion-logsql-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
