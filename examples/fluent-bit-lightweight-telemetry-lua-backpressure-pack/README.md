# CNCF Fluent Bit Lightweight Telemetry Pipelines, Lua Filters, Filesystem Buffering & OTel Pack

Original Apache-2.0 engineering runbook covering Fluent Bit tail checkpointing, filesystem storage chunks, Lua record enrichment, retry limits, and hot-reload operations.

## Included Skills
- `tail-db-checkpoints-and-multiline-parsers` - Tail SQLite Checkpoints & Multiline Stacktrace Parsing
- `filesystem-buffering-and-backpressure` - Filesystem Storage Chunks & Output Backpressure Control
- `lua-filters-and-internal-prometheus-metrics` - Lua Enrichment Filters & Internal Health Metrics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: eae2d5d4026d283f338c75bab963134d98c07a73c394802bd686acece1d996ca`)
- Verified `stateRoot`: `sha256-80c23b1e0f6ebf06c3be43f133ecb58e8f91f8d749b5ff782cabc035b65578cb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fluent-bit-lightweight-telemetry-lua-backpressure-pack/build.mjs
node examples/fluent-bit-lightweight-telemetry-lua-backpressure-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
