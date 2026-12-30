# NocoDB Airtable-Compatible Postgres Workspace, External Meta DB, Scoped Tokens & Webhook Sync Knowledge Pack

Original Apache-2.0 engineering runbook covering NocoDB NC_DB PostgreSQL metadata persistence, read-only external DB connections, API rate limits, and S3 attachments.

## Included Skills
- `postgres-nc-db-and-external-data-sources` - PostgreSQL Metadata Persistence & Least-Privilege External DB Users
- `auth-jwt-secret-and-api-token-hygiene` - Pinned JWT Secrets, Workspace RBAC & Scoped API Tokens
- `s3-attachments-and-webhook-throttling` - S3 Attachment Storage & Bulk-Import Webhook Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e651f88f2b77890c69bbdcc4d9933b1fb1045fb627505e14bbd881bd854bc796`)
- Verified `stateRoot`: `sha256-55e1435610d26a62733b65036ecb6b1250768a97777190583f6ab8cef07f7983`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nocodb-postgres-spreadsheet-api-pack/build.mjs
node examples/nocodb-postgres-spreadsheet-api-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
