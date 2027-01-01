# Qdrant Vector Database HNSW Indexing, Scalar Quantization & Sharding Pack

Original Apache-2.0 engineering runbook covering Qdrant HNSW m/ef_construct tuning, int8/binary quantization, payload indexing, and Raft distributed snapshots.

## Included Skills
- `hnsw-quantization-and-memmap-thresholds` - HNSW Graph Tuning, Scalar Quantization & Mmap Storage
- `raft-sharding-and-snapshot-recovery` - Distributed Shard Placement & Incremental Snapshots

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 90ffd3f7a260cae70876982e79098ac152dcbf5fa7702a21ad48e976a0734112`)
- Verified `stateRoot`: `sha256-f51d6634fa4f1f49b9d1c6052b8b01264ebeb04858bf25642218047652b59b6e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/qdrant-vector-database-hnsw-quantization-pack/build.mjs
node examples/qdrant-vector-database-hnsw-quantization-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
