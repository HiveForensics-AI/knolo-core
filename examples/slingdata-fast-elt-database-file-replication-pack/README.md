# Sling (slingdata.io) High-Speed Database-to-Warehouse ELT, Incremental Watermarks, Replication YAML & CI Hygiene Pack

Original Apache-2.0 engineering runbook covering Sling CLI declarative replication.yaml, incremental/backfill modes, Parquet S3 staging, and schema type-casting controls.

## Included Skills
- `declarative-replication-yaml-and-incremental-keys` - Declarative Replication YAML & Incremental Watermarks
- `bulk-copy-parquet-staging-and-concurrency-caps` - Native Bulk Loaders & Read-Replica Concurrency Caps
- `env-secret-connections-and-column-casting` - Secret-Free Connections & Explicit Column Type Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3a28e3276aec89d6dc6d253aed6ff28d39ba0413ae482e444493d4bc6d101ad2`)
- Verified `stateRoot`: `sha256-296d5c295c2c9c79c01e440adfc09826745e50be9c6978e21ed7b97b05d0ab91`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/slingdata-fast-elt-database-file-replication-pack/build.mjs
node examples/slingdata-fast-elt-database-file-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
