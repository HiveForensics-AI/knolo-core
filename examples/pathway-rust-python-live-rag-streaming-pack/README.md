# Pathway Rust-Powered Python Real-Time Streaming, Incremental Live RAG Indexing & Persistence Knowledge Pack

Original Apache-2.0 engineering runbook covering Pathway Timely Dataflow Python tables, live S3/Kafka/Drive RAG vector indexes, persistence snapshots, and license/runtime hygiene.

## Included Skills
- `incremental-live-rag-connectors` - Incremental Live RAG Pipelines & Real-Time Index Sync
- `persistence-snapshots-and-recovery` - Durable Persistence Snapshots & Zero-Recompute Restarts
- `async-udf-concurrency-and-backpressure` - Bounded Async UDF Concurrency & Downstream Rate-Limit Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b9dead0a98e184d439ecd2e3bafdb4056a9524c7d9f13e3a096501a9412d99fc`)
- Verified `stateRoot`: `sha256-9effe0e52a0b14ac295a1cab563adefcc0a15bf4e3bbfad0a373d4b5cf9c7a93`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pathway-rust-python-live-rag-streaming-pack/build.mjs
node examples/pathway-rust-python-live-rag-streaming-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
