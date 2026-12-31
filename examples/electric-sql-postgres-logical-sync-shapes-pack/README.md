# ElectricSQL Postgres Logical Replication Sync Engine, Shape Authorization, CDN Caching & Schema Evolution Knowledge Pack

Original Apache-2.0 engineering runbook covering ElectricSQL PostgreSQL wal_level=logical setup, authenticated Shape proxy authorization, CDN chunk caching, and WAL slot monitoring.

## Included Skills
- `postgres-logical-slot-and-wal-monitoring` - PostgreSQL Logical Replication Slot & pg_wal Guardrails
- `authenticated-shape-proxy-and-where-scoping` - Authenticated Shape Proxy & Tenant WHERE-Clause Isolation
- `cdn-cache-headers-and-zero-downtime-migrations` - CDN Shape Chunk Caching & Safe PostgreSQL DDL Migrations

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: dc26964ab704d7f43a2701d904829f5d6d33939749a0048b3d1ac745748c0bd4`)
- Verified `stateRoot`: `sha256-a3ac1b63cf1a0fba4714db297e9e94142a47aaf9837c72b1b9c7d1d432e0d0ca`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/electric-sql-postgres-logical-sync-shapes-pack/build.mjs
node examples/electric-sql-postgres-logical-sync-shapes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
