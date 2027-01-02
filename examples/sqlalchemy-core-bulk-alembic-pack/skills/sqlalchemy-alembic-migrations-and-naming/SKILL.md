---
name: sqlalchemy-alembic-migrations-and-naming
description: Prevent unnamed constraint bugs and accidental column drops in Alembic by setting MetaData naming_convention and auditing every autogenerate script.
---
# Alembic Naming Conventions & Safe Migrations

## Migration Hygiene
- Always attach an explicit `MetaData(naming_convention={"ix": ..., "uq": ..., "ck": ..., "fk": ..., "pk": ...})` to your SQLAlchemy `DeclarativeBase` before creating your first `alembic` revision so downgrades and constraint drops work reliably across PostgreSQL, MySQL, and SQLite.
- Never blindly trust `alembic revision --autogenerate`: autogenerate treats column renames as `DROP COLUMN` + `ADD COLUMN` (data loss!) and misses partial index/expression tweaks; always edit and review the generated script.
- Run `alembic check` in CI to catch unmigrated ORM model changes before merge, and execute `alembic upgrade head` in a single pre-deploy job.
