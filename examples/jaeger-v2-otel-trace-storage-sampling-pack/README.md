# CNCF Jaeger v2 OpenTelemetry Collector Architecture, Storage & Adaptive Sampling Pack

Original Apache-2.0 engineering runbook covering Jaeger v2 OTel-native pipeline, adaptive probabilistic sampling, OpenSearch/ClickHouse trace TTL, and SPM metrics.

## Included Skills
- `adaptive-sampling-and-tail-filtering` - Adaptive Sampling Policies & Error/Latency Retention
- `trace-storage-ttl-and-span-metrics` - Index Rollover TTL & Span Metrics (SPM) Aggregation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8e7c8980ee0ee22b9827aa8afd92a3234865256896149f417a82939850ef4294`)
- Verified `stateRoot`: `sha256-190ac1ff8e80e45de52a411a843459837897c5ee3c2524fc0837ef2f16582f57`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/jaeger-v2-otel-trace-storage-sampling-pack/build.mjs
node examples/jaeger-v2-otel-trace-storage-sampling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
