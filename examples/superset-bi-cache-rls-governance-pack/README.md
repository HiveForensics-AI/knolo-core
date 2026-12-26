# Apache Superset Async Celery Queries, Redis Result Caching & Row-Level Security Knowledge Pack

Production BI platform engineering for Apache Superset async query workers, Redis cache warmup, Row-Level Security filters, and metadata DB stability.

## Included Skills
- `superset-async-celery-and-redis-cache` - Async Celery Query Execution, Redis Results Backend & Cache Warmup
- `superset-rls-rbac-and-sql-lab-limits` - Row-Level Security (RLS) Predicates, Read-Only DB Users & SQL Lab Row Caps
- `superset-metadata-db-and-asset-gitops` - PostgreSQL Metadata DB, SECRET_KEY Rotation & Versioned Asset Export/Import

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 25c97a3232ae6d562f44e2641e42f0fc2c534a7b277ff09ec71b1037abea7358`)
- Verified `stateRoot`: `sha256-07ae9eb75abedf9231facff28040d8817774dc0a1f0b8e405b98c8868eb93a3a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/superset-bi-cache-rls-governance-pack/build.mjs
node examples/superset-bi-cache-rls-governance-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
