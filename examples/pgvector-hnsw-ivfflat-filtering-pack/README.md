# pgvector HNSW vs IVFFlat Index Tuning, iterative_scan Filtering & Halfvec Memory Knowledge Pack

PostgreSQL vector search engineering for pgvector HNSW/halfvec RAM sizing, iterative_scan filtered recall, operator-class matching, and maintenance_work_mem builds.

## Included Skills
- `pgvector-hnsw-vs-ivfflat-and-halfvec` - Choosing HNSW Over IVFFlat, halfvec/bit Quantization & maintenance_work_mem Builds
- `pgvector-filtered-queries-and-iterative-scan` - Solving Post-Filter Empty Results with hnsw.iterative_scan, Partitioning & Exact Op-Class
- `pgvector-vacuum-bloat-and-hybrid-rrf` - Autovacuum Hygiene for HNSW Updates, Hybrid tsvector+pgvector RRF & EXPLAIN Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 198d344e6c0868e3c98d1bc84540a7bba8b2abe2c7ca147ac3dd53bb9d46956b`)
- Verified `stateRoot`: `sha256-03544c6eb51d40b80b0344633eb867f40f330d1f167cd3da9d10ad3ce30f1ef0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgvector-hnsw-ivfflat-filtering-pack/build.mjs
node examples/pgvector-hnsw-ivfflat-filtering-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
