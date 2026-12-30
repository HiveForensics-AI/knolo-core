# Vespa Hybrid Lexical-Vector Search, Phased Tensor Ranking & Content-Cluster Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Vespa HNSW + BM25 schemas, multi-phase ranking expressions, stateless container vs content-node sizing, and safe schema deploys.

## Included Skills
- `hybrid-bm25-hnsw-and-phased-ranking` - Hybrid BM25 + HNSW Retrieval & Multi-Phase Ranking
- `content-cluster-redundancy-and-headroom` - Content-Cluster Redundancy & Disk/Memory Feed-Block Headroom
- `validation-overrides-and-feed-backpressure` - Safe Application Package Deploys & Backpressure-Aware Feeding

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b9eba8228f0963976affee3f533ae8f546683d062a54715782e32df5d80d4a56`)
- Verified `stateRoot`: `sha256-e15d0e7210e82e7e6d492713fe2e5867ff55cd655f6ee16b89415db801b1772d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vespa-hybrid-tensor-search-ranking-pack/build.mjs
node examples/vespa-hybrid-tensor-search-ranking-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
