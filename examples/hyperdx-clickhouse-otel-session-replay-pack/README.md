# HyperDX ClickHouse OpenTelemetry Logs, Traces & Session Replay Correlation Knowledge Pack

Original Apache-2.0 engineering runbook covering HyperDX ClickHouse schema/TTL sizing, OTel trace-to-replay correlation, Lucene search indexing, and alert routing.

## Included Skills
- `otel-trace-and-session-replay-linking` - Frontend Session Replay to Backend OTel Trace Correlation
- `clickhouse-storage-and-ttl-sizing` - ClickHouse Log/Trace Retention & High-Volume Ingestion Tuning
- `saved-search-alerts-and-noise-hygiene` - Actionable Saved-Search Alerts & Grouping Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a17c59da17ffee70d29703afbf6d250fcca2e718bf9d7ef2eb6c18f2405b40d5`)
- Verified `stateRoot`: `sha256-0105243a4076beb23ab40add36262b1587985390cec9c66d0e5770aed330eec7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hyperdx-clickhouse-otel-session-replay-pack/build.mjs
node examples/hyperdx-clickhouse-otel-session-replay-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
