# LanceDB Serverless Object-Storage Vector Indexes, IVF-PQ & Compaction Knowledge Pack

Serverless multimodal vector storage practices for LanceDB Lance columnar format, IVF-PQ/IVF-HNSW-SQ index sizing, fragment compaction, and S3 version pruning.

## Included Skills
- `lancedb-ivf-pq-and-scalar-indexes` - IVF-PQ / IVF-HNSW-SQ Parameter Tuning, Scalar Pre-Filter Indexes & Refine Factor
- `lancedb-compaction-and-fragment-hygiene` - Batch Appends Over Single-Row Writes, Fragment Compaction & Old Version Cleanup
- `lancedb-object-storage-caching-and-schemas` - NVMe Disk Caching for S3/GCS Tables, Explicit PyArrow Schemas & Multimodal Blobs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: dbbb01307f9284ba6e07d984ccb012d0d1abed8bd2ba61bc39d9b45b48d7bf44`)
- Verified `stateRoot`: `sha256-4e79d23f8f46bb8539dcb61dc40eb06ca37f94b563db09ca34dca8a08acbe919`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/lancedb-ivf-pq-object-storage-pack/build.mjs
node examples/lancedb-ivf-pq-object-storage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
