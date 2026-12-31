# OpenLLMetry (Traceloop) OpenTelemetry GenAI Semantic Conventions, Multi-Backend Routing & Content Privacy Pack

Original Apache-2.0 engineering runbook covering OpenLLMetry OTel GenAI span instrumentation, TRACELOOP_TRACE_CONTENT privacy toggles, workflow decorators, and vendor-neutral OTLP export.

## Included Skills
- `vendor-neutral-otel-genai-instrumentation` - Vendor-Neutral GenAI Semantic Conventions & OTLP Routing
- `trace-content-privacy-and-attribute-scrubbing` - Prompt Privacy Toggles & Collector-Side Attribute Scrubbing
- `token-cost-dashboards-and-tail-sampling` - Token Cost Metrics & Tail-Sampling Collector Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5c07a5af6b9f424b33a585a0c46714607be360f47bb3986476dbb1f16804b6eb`)
- Verified `stateRoot`: `sha256-0381e9bf49f4736ea9998823ea940a2626b5c2017e558dc542407d3f3d535dd5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openllmetry-traceloop-otel-genai-conventions-pack/build.mjs
node examples/openllmetry-traceloop-otel-genai-conventions-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
