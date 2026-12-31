---
name: reject-logs-and-post-migration-constraints
description: Inspect pgloader summary reject files and validate sequences, encodings, and constraints before cutover.
---
# Reject File Audits & Post-Migration Constraint Verification

## Operational Guidance
- Configure --logfile and inspect every rejected row in the pgloader reject directory (often caused by invalid UTF-8 bytes or NUL 0x00 chars in MySQL text columns, which PostgreSQL rejects).
- Run post-migration ANALYZE, verify all sequences sit above MAX(id), and execute application integration tests against the migrated PostgreSQL schema before retiring MySQL.
