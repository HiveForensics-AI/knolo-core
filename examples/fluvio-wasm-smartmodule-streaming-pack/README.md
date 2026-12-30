# Fluvio Rust Event Streaming, WebAssembly SmartModules & SPU Partition Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Fluvio SC/SPU Raft metadata separation, inline WebAssembly SmartModule transforms, and topic retention/compression tuning.

## Included Skills
- `spu-partition-replication-and-retention` - Fluvio SPU Replication Topology & Segment Retention Bounds
- `wasm-smartmodule-inline-transforms` - Deterministic WebAssembly SmartModule Pipeline Design
- `producer-batching-and-connector-checkpoints` - Producer Batching, Compression & Connector Offset Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7fe07d3c04a6fc084ca7493dc5cbcf80366144a7c13862a4fe146728fb138254`)
- Verified `stateRoot`: `sha256-3ebfccb490126639c01d1bd2ad14e3988c71e9d12599f5c0957656784a6d588e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fluvio-wasm-smartmodule-streaming-pack/build.mjs
node examples/fluvio-wasm-smartmodule-streaming-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
