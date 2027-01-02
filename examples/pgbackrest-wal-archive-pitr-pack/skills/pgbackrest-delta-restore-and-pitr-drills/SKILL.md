---
name: pgbackrest-delta-restore-and-pitr-drills
description: Execute safe PostgreSQL Point-in-Time Recovery with pgBackRest --delta, explicit target-action, and isolated automated restore drills.
---
# Point-in-Time Recovery & Restore Drills

## Recovery Operations
- Use `pgbackrest restore --type=time --target="2026-12-26 10:15:00+00" --target-action=pause` when investigating accidental `DROP TABLE` incidents so you can inspect recovered tables in read-only mode before calling `pg_wal_replay_resume()` / `pg_promote()`.
- Pass `--delta` when restoring over an existing cluster data directory to hash-compare files and transfer only changed blocks, cutting multi-terabyte RTO dramatically.
- Disable `archive_mode` or override `archive_command=/bin/true` in isolated PITR drill instances so a test recovery can never push rogue WAL timelines into the production repository.
