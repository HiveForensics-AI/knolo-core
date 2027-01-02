# RisingWave Streaming SQL, Watermarks & S3 State Checkpointing Knowledge Pack

Original Apache-2.0 engineering runbook covering RisingWave incremental materialized views, event-time watermarks, Hummock S3 state compaction, and sink idempotency.

## Included Skills
- `watermarks-and-state-size-bounds` - Event-Time Watermarks, Temporal Filters & Unbounded Join Prevention
- `hummock-compaction-and-barriers` - Hummock S3 Checkpointing, Barrier Latency & Backfill Isolation
- `sink-decoupling-and-upsert-keys` - Decoupled Sinks, Primary Keys & Exactly-Once Delivery Guarantees

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8493c0a6bdacb05d6a83476479b947b496651bb1b6b5943ad44471ff2745dead`)
- Verified `stateRoot`: `sha256-e2bf376d50992a844216db5ce5b58856bbff3e3e132aeb5406f21f14d3181239`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/risingwave-streaming-materialized-views-pack/build.mjs
node examples/risingwave-streaming-materialized-views-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
