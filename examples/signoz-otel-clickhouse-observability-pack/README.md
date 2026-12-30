# SigNoz OpenTelemetry Collector Pipelines, ClickHouse TTL Sharding & Tail-Based Sampling Knowledge Pack

Original Apache-2.0 engineering runbook covering SigNoz OTel tail sampling, ClickHouse trace/log/metric TTL sizing, and high-cardinality attribute hygiene.

## Included Skills
- `otel-tail-sampling-and-memory-limiters` - SigNoz OTel Tail-Based Sampling & Collector Backpressure
- `clickhouse-ttl-and-cold-storage-tiers` - ClickHouse Per-Signal Retention TTL & S3 Cold Tiering
- `attribute-cardinality-and-red-alerts` - Span Attribute Cardinality Hygiene & Service RED Alerting

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9422d064dae0f41affc0af2cbf7ed06fbd0c487baae02f3f7ee76c7510b967ec`)
- Verified `stateRoot`: `sha256-f3203b6576e24dd61a3e392d1371291e16b00c27dc749268c77be560efb5b5ec`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/signoz-otel-clickhouse-observability-pack/build.mjs
node examples/signoz-otel-clickhouse-observability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
