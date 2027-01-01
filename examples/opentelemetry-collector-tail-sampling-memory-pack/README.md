# CNCF OpenTelemetry Collector Pipelines, memory_limiter, Tail Sampling & Gateway Scaling Pack

Original Apache-2.0 engineering runbook covering OTel Collector Agent/Gateway split, mandatory memory_limiter ordering, consistent trace-ID routing for tail sampling, and zPages.

## Included Skills
- `memory-limiter-and-batch-ordering` - Mandatory memory_limiter First Processor & Batch Sizing
- `two-tier-gateway-tail-sampling` - Two-Tier LoadBalancing Exporter for Accurate Tail Sampling
- `internal-telemetry-and-pii-redaction` - OTel Internal Metrics, Redaction Processor & TLS

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4b716efd24ea909c07be8fe3481b8c39973e988d05a85e646bcaaa8a53a40fea`)
- Verified `stateRoot`: `sha256-d241a90a78462cdca152da6f0691e250cd71ef99680162cf0f9af41e5906f52c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opentelemetry-collector-tail-sampling-memory-pack/build.mjs
node examples/opentelemetry-collector-tail-sampling-memory-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
