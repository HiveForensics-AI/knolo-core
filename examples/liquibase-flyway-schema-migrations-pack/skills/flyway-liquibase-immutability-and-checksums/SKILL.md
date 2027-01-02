---
name: flyway-liquibase-immutability-and-checksums
description: Keep Flyway and Liquibase schema history trustworthy by never editing applied migrations and enforcing validate/status in CI.
---
# Immutable Migrations & Checksum Hygiene

## Schema History Rules
- Treat every applied `flyway` (`V*__*.sql`) or Liquibase changeset as strictly immutable; never edit an already-deployed migration file (which breaks `flyway_schema_history` / `DATABASECHANGELOG` checksums) and never normalize running `flyway repair` in production.
- Keep `outOfOrder=false` in production and use timestamped version prefixes (`V202612261200__add_idx.sql`) so parallel feature branches never collide on sequential integers like `V42`.
- Run migrations in a dedicated pre-deploy CI/Kubernetes Job (with a single replica) rather than inside every application pod startup, avoiding lock contention and half-migrated crash loops.
