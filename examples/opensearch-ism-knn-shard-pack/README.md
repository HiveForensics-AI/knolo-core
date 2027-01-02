# OpenSearch Shard Sizing, ISM Rollover Policies & k-NN HNSW Memory Budgets Knowledge Pack

Production operations handbook for OpenSearch shard capacity planning, Index State Management rollovers, and native k-NN vector graph RAM sizing.

## Included Skills
- `opensearch-shard-sizing-and-ism-rollover` - Shard Sizing, ISM Rollover Aliases & Oversharding Prevention
- `opensearch-knn-hnsw-memory-and-engine` - k-NN HNSW Off-Heap Memory Budgets, Faiss/Lucene Engine & Circuit Breakers
- `opensearch-cluster-quorum-and-snapshots` - Dedicated Cluster-Manager Quorum, Snapshot S3 Repositories & Mapping Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 74ecee045dfb80f6bccfd16a085f63ec8bab3e02942cb45119f1e840d9625363`)
- Verified `stateRoot`: `sha256-2f573d5d889850af761687259a042ccda4aaf90c0585ad66d2e3a001a8e1747b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opensearch-ism-knn-shard-pack/build.mjs
node examples/opensearch-ism-knn-shard-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
