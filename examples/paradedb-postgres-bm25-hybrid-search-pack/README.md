# ParadeDB PostgreSQL BM25 Tantivy Indexes, Hybrid Vector-Lexical Fusion & VACUUM Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering ParadeDB pg_search BM25 index design, Reciprocal Rank Fusion with pgvector, and PostgreSQL WAL/VACUUM maintenance.

## Included Skills
- `bm25-index-key-fields-and-tokenizers` - ParadeDB BM25 Index Design, Tokenizers & Fast Fields
- `hybrid-bm25-pgvector-rrf-queries` - Hybrid BM25 + pgvector Reciprocal Rank Fusion (RRF) Tuning
- `bulk-indexing-wal-and-vacuum-hygiene` - Bulk Load Indexing, WAL Sizing & Autovacuum Maintenance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bab945b9f1a82630e876be996bda0e4c29df7ceb02038f15ca3aff8c742e108f`)
- Verified `stateRoot`: `sha256-96038db702f4a78b5918efa70201bc87121faf6b3a6605751cfb164ea0a39dbe`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/paradedb-postgres-bm25-hybrid-search-pack/build.mjs
node examples/paradedb-postgres-bm25-hybrid-search-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
