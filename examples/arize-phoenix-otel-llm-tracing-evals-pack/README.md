# Arize Phoenix OpenTelemetry LLM Tracing, OpenInference Spans, Retrieval Diagnostics & Postgres Storage Pack

Original Apache-2.0 engineering runbook covering Arize Phoenix OTLP/gRPC collectors, OpenInference auto-instrumentation, PostgreSQL retention, and RAG retrieval precision audits.

## Included Skills
- `openinference-otlp-collection-and-project-isolation` - OpenInference OTLP Ingestion & Project Isolation
- `postgres-persistence-and-auth-hardening` - PostgreSQL Persistence, API-Key Auth & Retention Policies
- `rag-retrieval-and-hallucination-eval-loops` - RAG Retrieval Diagnostics & Experiment Regression Tracking

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e31834e06f18eb2cacd78694c560a3ca335ec252f2446dfcd4539f004fcda260`)
- Verified `stateRoot`: `sha256-311dad2bbb1cfefd820469d5871256187facb151fb7d503b2cdc04b503f62291`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/arize-phoenix-otel-llm-tracing-evals-pack/build.mjs
node examples/arize-phoenix-otel-llm-tracing-evals-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
