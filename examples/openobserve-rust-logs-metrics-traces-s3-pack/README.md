# OpenObserve (ZincObserve) Rust Observability Platform, S3 Parquet Ingestion, VRL Pipelines & Retention Tuning Pack

Original Apache-2.0 engineering runbook covering OpenObserve stateless ingester/querier scaling, S3 Parquet compaction, VRL log enrichment/redaction, and alert routing.

## Included Skills
- `s3-parquet-compaction-and-wal-durability` - S3 Parquet Storage, Compactor Sizing & Ingester WAL Safety
- `vrl-ingestion-pipelines-and-pii-redaction` - In-Flight VRL Log Parsing & PII Redaction Pipelines
- `stream-retention-and-oidc-rbac-governance` - Per-Stream Retention Lifecycles & OIDC Access Controls

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bc84bd6256b209f9b77e3e18f7bf2679ce7a00deef9b45f6977756f076e84868`)
- Verified `stateRoot`: `sha256-ab391f312e3c2b5d8791dc48cdffee6f6c3fa047c30cd9f539cf3de3d3525eaf`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openobserve-rust-logs-metrics-traces-s3-pack/build.mjs
node examples/openobserve-rust-logs-metrics-traces-s3-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
