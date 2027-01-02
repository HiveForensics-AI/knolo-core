# OpenTelemetry Collector Pipelines, Memory Limiter & Tail Sampling Knowledge Pack

Apache-2.0 observability engineering pack for OTel Collector memory_limiter ordering, resilient batching, tail-based sampling routing, and semantic conventions.

## Included Skills
- `otel-collector-memory-batch-order` - OTel Collector Processor Ordering, memory_limiter & Sending Queues
- `otel-tail-sampling-loadbalancing` - OTel TailSamplingGateway, Trace-ID Routing & Policy Tuning
- `otel-pii-redaction-semconv` - OTel Semantic Conventions, PII Redaction & Resource Attributes

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4fde25f131766a0ca4dd63f5c576a52183c54cf46db9da8e9f3d8c80f42a3550`)
- Verified `stateRoot`: `sha256-04526f8d1359ddada8193d940cc20a2283388acec693968a1a6973b29b6aab89`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opentelemetry-collector-sampling-pipelines-pack/build.mjs
node examples/opentelemetry-collector-sampling-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
