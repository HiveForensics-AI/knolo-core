# CNCF Thanos Global Prometheus Storage, Sidecar/Receive, Compactor Retention & Query Caching Pack

Original Apache-2.0 engineering runbook covering Thanos Sidecar vs Receive ingestion, singleton Compactor downsampling, Store Gateway index caching, and Query Frontend.

## Included Skills
- `singleton-compactor-and-downsampling` - Singleton Thanos Compactor, Retention & Block Integrity
- `store-gateway-index-cache-and-frontend` - Store Gateway Index Caching & Query Frontend Splitting
- `external-labels-and-dedup-hygiene` - Replica External Labels & Querier Deduplication

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 72621bdcc8ab18323595d396d7a610204fffe5e77566af1361ad7f7b102fa820`)
- Verified `stateRoot`: `sha256-28c71918a042301aea23d7954ad402c0a45e516cc1a3c4ed604bb172006e637e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-thanos-object-storage-compactor-ops-pack/build.mjs
node examples/kubernetes-thanos-object-storage-compactor-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
