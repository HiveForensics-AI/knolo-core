# Jaeger Distributed Tracing, Tail-Based Sampling & SpanMetrics Storage Sizing Knowledge Pack

Distributed tracing architecture standards for Jaeger OpenTelemetry ingestion, tail-sampling error retention, trace-context propagation, and storage retention.

## Included Skills
- `jaeger-tail-sampling-and-loadbalancing` - OTel Collector Tail-Based Sampling, Trace-ID Routing & Error Retention
- `jaeger-w3c-tracecontext-and-span-hygiene` - W3C TraceContext Propagation, Async Queue Links & Low-Cardinality Span Names
- `jaeger-storage-retention-and-spanmetrics` - Storage Backend Retention, SpanMetrics Connector & Dependency DAGs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 45b6bacab8371f3291e4c3e712475218d42bb56dbacbdf696fb14fc4090940bb`)
- Verified `stateRoot`: `sha256-d90b96c8f854288732630dfd1f8ab3e10601e268ab85b919193169604c0d8ba7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/jaeger-tail-sampling-spanmetrics-pack/build.mjs
node examples/jaeger-tail-sampling-spanmetrics-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
