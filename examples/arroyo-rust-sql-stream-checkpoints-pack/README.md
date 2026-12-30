# Arroyo Rust SQL Stream Processing, Chandy-Lamport Checkpoints & S3/Kafka Pipelines Knowledge Pack

Original Apache-2.0 engineering runbook covering Arroyo streaming SQL windows/watermarks, S3 checkpoint compaction, Kafka/Iceberg sinks, and Rust/Python UDF safety.

## Included Skills
- `streaming-sql-windows-and-watermarks` - Bounded Streaming SQL Windows & Event-Time Watermarks
- `s3-checkpoint-compaction-and-recovery` - Chandy-Lamport Checkpointing, Compaction & Rescaling
- `transactional-sinks-and-rust-udf-hygiene` - Idempotent Sink Configuration & High-Throughput Rust UDFs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 267155c50c1d3218fa7841f5299a1ab9d77f452dedbfef2673a9ea42912b0700`)
- Verified `stateRoot`: `sha256-bd2a5820dc78b1c1825244a25166e7cb6ba260577e510da4b81332a8dd856e8c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/arroyo-rust-sql-stream-checkpoints-pack/build.mjs
node examples/arroyo-rust-sql-stream-checkpoints-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
