# FerretDB MongoDB Wire-Protocol Proxy on PostgreSQL/DocumentDB, JSONB Indexing & Migration Knowledge Pack

Original Apache-2.0 engineering runbook covering FerretDB PostgreSQL/DocumentDB backend sizing, JSONB expression/GIN indexes, wire-protocol telemetry, and safe migration validation.

## Included Skills
- `documentdb-backend-and-index-parity` - FerretDB Query Pushdown & PostgreSQL Backend Index Parity
- `connection-pooling-and-stateless-replicas` - Stateless FerretDB Scaling & PostgreSQL Pool Guardrails
- `backup-pitr-and-compatibility-regression` - PostgreSQL PITR Backups & Wire-Protocol Regression Checks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7b99bfb73f76b00d637a566964c1441cc299029773f36dd430fc5299804414f5`)
- Verified `stateRoot`: `sha256-a347fee80f57aab52471906cf16791db576d8c971a2f039fd88783b8b4daf112`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ferretdb-postgres-documentdb-wire-pack/build.mjs
node examples/ferretdb-postgres-documentdb-wire-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
