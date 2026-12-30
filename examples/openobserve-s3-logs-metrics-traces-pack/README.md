# OpenObserve S3-Native Logs, Metrics & Traces Ingestion, VRL Pipelines & Parquet Compaction Knowledge Pack

Original Apache-2.0 engineering runbook covering OpenObserve OTLP/HTTP bulk ingestion, VRL real-time enrichment/redaction pipelines, and S3 Parquet compactor tuning.

## Included Skills
- `vrl-ingestion-pipelines-and-pii-redaction` - Ingestion-Time VRL Normalization & PII Secret Redaction
- `parquet-compaction-and-partition-keys` - Parquet Compaction Hygiene & Partition-Key Selection
- `querier-cache-and-sql-alert-budgets` - Querier Disk Caching & Bounded Real-Time Alerting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 91ecd0cea42f5823fe73ed80e045f6335cfea4ec24d17fde7a99e8efa50aa220`)
- Verified `stateRoot`: `sha256-f51368d4a9123bd25b71a9adec2b2ec018330d7a54506266cd4a66acb2d40293`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openobserve-s3-logs-metrics-traces-pack/build.mjs
node examples/openobserve-s3-logs-metrics-traces-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
