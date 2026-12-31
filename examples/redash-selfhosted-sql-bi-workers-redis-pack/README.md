# Redash Self-Hosted SQL Analytics & Dashboards, Celery/RQ Worker Pools, Read-Only Data Sources & Query Caching Pack

Original Apache-2.0 engineering runbook covering Redash adhoc vs scheduled worker isolation, PostgreSQL metadata backups, read-only warehouse credentials, and query timeout caps.

## Included Skills
- `adhoc-vs-scheduled-worker-queue-isolation` - Ad-Hoc vs Scheduled RQ Worker Pool Isolation
- `readonly-datasource-users-and-secret-key-backup` - Secret Key Custody & Strict Read-Only Data Sources
- `sso-group-permissions-and-api-key-hygiene` - SSO Group Scoping & Public Link Governance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: dabac92fb7010f05bf02030550ce5be945ec6e10dd7310e1d12a66455158aa9e`)
- Verified `stateRoot`: `sha256-5bb94294d94d1619a9d68a2ef025ff696746cdbcec17bc89f16a940956c5ee35`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/redash-selfhosted-sql-bi-workers-redis-pack/build.mjs
node examples/redash-selfhosted-sql-bi-workers-redis-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
