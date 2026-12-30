# Chroma Vector Database Multi-Tenant Collections, HNSW Persistence & Metadata Filtering Knowledge Pack

Original Apache-2.0 engineering runbook covering Chroma client-server deployment, tenant/database isolation, HNSW space/ef tuning, and consistent backup snapshots.

## Included Skills
- `client-server-mode-and-tenant-isolation` - Client-Server Chroma Architecture & Multi-Tenant Scoping
- `hnsw-metric-and-batch-upsert-hygiene` - HNSW Distance Metric Pinning & Idempotent Batch Upserts
- `metadata-filtering-and-snapshot-backups` - Typed Metadata Filtering & Consistent Persistence Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4b2f6096d3f203a123f33d2d44b586ec0231f32e1a30bcdc3c0cc4eacd0c5372`)
- Verified `stateRoot`: `sha256-86baf8f5d865d1414410171e4190918abd50adea11dae2703299053cf0f41867`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/chroma-vector-hnsw-tenant-collections-pack/build.mjs
node examples/chroma-vector-hnsw-tenant-collections-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
