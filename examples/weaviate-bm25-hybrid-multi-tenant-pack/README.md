# Weaviate Multi-Tenancy, Hybrid BM25/Vector Fusion & PQ Compression Knowledge Pack

Vector database engineering for Weaviate native multi-tenant shards, hybrid alpha/fusion tuning, Product/Binary Quantization RAM savings, and async indexing.

## Included Skills
- `weaviate-native-multi-tenancy-and-offloading` - Native Multi-Tenancy Shards, HOT/COLD/FROZEN States & Avoiding Tenant Filter Traps
- `weaviate-hybrid-fusion-and-quantization` - Hybrid BM25+Vector Alpha/RelativeScoreFusion & PQ/BQ/SQ Memory Compression
- `weaviate-batch-ingestion-and-backups` - Dynamic Batching, Async Vector Indexing & S3/GCS Cluster Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 789aabdc64f677db1b0f5aea1b8bbdad6fa69072be5a8ed771451ec4ae4b9e53`)
- Verified `stateRoot`: `sha256-14db910296edfd7b74da4b082896e25b1d1dc8f899c868a5906365e4d9031b7a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/weaviate-bm25-hybrid-multi-tenant-pack/build.mjs
node examples/weaviate-bm25-hybrid-multi-tenant-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
