# Metabase Signed Embedding Security, Query Caching & Read-Only Warehouse Isolation Knowledge Pack

Self-hosted BI engineering for Metabase signed JWT/iframe embedding, read-only analytical DB roles, TTL query caching, and application DB backups.

## Included Skills
- `metabase-signed-embedding-and-locked-params` - Server-Signed Embedding JWTs, Locked Tenant Parameters & Short Token Expiry
- `metabase-readonly-warehouse-and-caching` - Read-Only Warehouse Users, Statement Timeouts & Dashboard Query Caching
- `metabase-app-db-postgres-and-upgrades` - Managed PostgreSQL App DB, Pre-Upgrade Snapshots & MB_ENCRYPTION_SECRET_KEY

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e8132a9da3b6d2f9e70e97605daae3d09d0e4c92888edb77497f606cd3bd9791`)
- Verified `stateRoot`: `sha256-82faf55c8547c5229e53633d0adb11e0b983132e19d379b102cc972427e96521`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/metabase-query-cache-embedding-pack/build.mjs
node examples/metabase-query-cache-embedding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
