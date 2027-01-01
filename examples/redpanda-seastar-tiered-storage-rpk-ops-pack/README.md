# Redpanda C++ Streaming, Raft Segment Compaction & Shadow Indexing Pack

Original Apache-2.0 engineering runbook covering Redpanda rpk autotune, cloud storage shadow indexing, partition balancing, and schema registry operations.

## Included Skills
- `rpk-iotune-and-continuous-partition-balancing` - rpk Hardware Autotuning & Continuous Data Balancing
- `tiered-storage-and-retention-guardrails` - Cloud Storage Tiering & Local Cache Eviction Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c726ffc1c9db908bfa09e6f1bf9b9db239f774cbd3827d5ce663ea023210f7dc`)
- Verified `stateRoot`: `sha256-10fd438ce9f1389004d19b566628a47e3283080bea98e23813f41fb95fa1e690`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/redpanda-seastar-tiered-storage-rpk-ops-pack/build.mjs
node examples/redpanda-seastar-tiered-storage-rpk-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
