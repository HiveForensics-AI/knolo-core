# SQLAlchemy 2.0 Core Bulk Operations, Alembic Offline Migrations & Pool Pre-Ping Knowledge Pack

Python database engineering for SQLAlchemy 2.0 typed queries, bulk insert/upsert performance, Alembic autogenerate review discipline, and connection pool health.

## Included Skills
- `sqlalchemy-alembic-migrations-and-naming` - Deterministic Naming Conventions, Reviewing Alembic Autogenerate & Batch/Lock Safety
- `sqlalchemy-2-core-bulk-and-n-plus-one` - SQLAlchemy 2.0 insert().values() Bulk Ops, selectinload & Session Scope Hygiene
- `sqlalchemy-pool-pre-ping-and-fork-safety` - pool_pre_ping=True, pool_recycle & Engine.dispose() Across Worker Forks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 31996eaf2fa3ba5fcf61125b608753b80322ade7e3fbd2dfb146cb4967923202`)
- Verified `stateRoot`: `sha256-f9d329a921fcd82f6ed8e9271b5a7d94d4576978e500d12eb91948f3f6462a86`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sqlalchemy-core-bulk-alembic-pack/build.mjs
node examples/sqlalchemy-core-bulk-alembic-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
