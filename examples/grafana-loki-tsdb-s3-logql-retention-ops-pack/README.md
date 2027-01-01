# Grafana Loki 3 TSDB Schema v13, S3 Object Storage, Structured Metadata & LogQL Limits Pack

Original Apache-2.0 engineering runbook covering Loki TSDB v13 indexing, low-cardinality label discipline, structured metadata, Compactor retention, and LogQL query safety.

## Included Skills
- `low-cardinality-labels-and-structured-metadata` - Low-Cardinality Stream Labels & Structured Metadata
- `tsdb-v13-compactor-retention` - TSDB v13 Compactor Retention & S3 Lifecycle Hygiene
- `ruler-recording-rules-and-ingester-wal` - Loki Ruler Alerts, Recording Rules & Ingester WAL Recovery

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fab14d353a5e5cd70b77182d58f37dfc745d3136ae5da09b88a161201ee6729f`)
- Verified `stateRoot`: `sha256-0dd3a9b1f56050beab0719af2030fa96e64d162c02c4f4674d4a77ba80985fd3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grafana-loki-tsdb-s3-logql-retention-ops-pack/build.mjs
node examples/grafana-loki-tsdb-s3-logql-retention-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
