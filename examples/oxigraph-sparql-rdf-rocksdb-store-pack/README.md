# Oxigraph Rust SPARQL 1.1 Triple Store, RocksDB Bulk Loading & Named-Graph Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering Oxigraph RocksDB bulk N-Triples/N-Quads loading, named-graph tenancy, SPARQL query timeouts, and backup snapshots.

## Included Skills
- `bulk-nquads-loading-and-rocksdb-tuning` - Offline N-Quads Bulk Loading & RocksDB Storage Hygiene
- `named-graph-tenancy-and-update-isolation` - Named-Graph Partitioning & Read/Update Endpoint Hardening
- `sparql-query-bounding-and-backups` - SPARQL Cartesian-Join Guardrails & Hot Backup Snapshots

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fef6ce4d2fa94a1a5eb1eceae25eab4111e67fdacc9731a99414547adf46418c`)
- Verified `stateRoot`: `sha256-8380bcc28ef4cc409486dd744efe0ccafad1eadb892bfca13baa9d6cdcc95390`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/oxigraph-sparql-rdf-rocksdb-store-pack/build.mjs
node examples/oxigraph-sparql-rdf-rocksdb-store-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
