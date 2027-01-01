# Strapi Headless CMS Production Operations, PostgreSQL Pooling, RBAC Tokens & S3 Media Pack

Original Apache-2.0 engineering runbook covering Strapi v4/v5 PostgreSQL deployment, API token scoping, S3/R2 upload providers, and zero-downtime schema migrations.

## Included Skills
- `postgres-pool-and-secret-hygiene` - PostgreSQL Connection Pooling & Mandatory Secret Keys
- `s3-upload-provider-and-cdn-csp` - S3/R2 Upload Provider & Admin Panel CSP Configuration
- `read-only-production-and-backup-drills` - Immutable Production Schema & Content Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9b32c4f812e1ccf51b0ed6580d0f43c807247faf41b9dd9eb3521d3589987d6e`)
- Verified `stateRoot`: `sha256-eecde2382acd9c97e2a97976c0f268c51b50a28dcb79f195cbe0962cb79b7470`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/strapi-headless-cms-postgres-rbac-s3-ops-pack/build.mjs
node examples/strapi-headless-cms-postgres-rbac-s3-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
