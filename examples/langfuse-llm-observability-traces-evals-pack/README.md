# Langfuse Self-Hosted LLM Observability, ClickHouse Trace Ingestion, Prompt Versioning & Automated Evals Pack

Original Apache-2.0 engineering runbook covering Langfuse v3 ClickHouse/Redis/S3 ingestion pipelines, SDK async batch flushing, PII masking, and production prompt label rollbacks.

## Included Skills
- `async-sdk-batching-and-pii-masking` - Non-Blocking Trace Flushing & In-SDK PII Redaction
- `clickhouse-s3-worker-scaling-and-retention` - Langfuse v3 ClickHouse/Redis Scaling & Trace TTL Hygiene
- `prompt-labels-and-regression-eval-datasets` - Immutable Prompt Labels & Dataset Regression Gating

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 90343d053efb742889c91179666dd96ce6c126a48807119bc5907dfb50dc9053`)
- Verified `stateRoot`: `sha256-42a333ad81f98fd46fbc7edaccbac3c5fa1b0456f03460f48274113f13dc35d8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/langfuse-llm-observability-traces-evals-pack/build.mjs
node examples/langfuse-llm-observability-traces-evals-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
