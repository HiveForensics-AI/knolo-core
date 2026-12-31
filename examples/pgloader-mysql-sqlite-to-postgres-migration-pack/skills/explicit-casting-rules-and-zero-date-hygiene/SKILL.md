---
name: explicit-casting-rules-and-zero-date-hygiene
description: Declare explicit pgloader CAST rules for MySQL tinyint(1), unsigned ints, enums, and 0000-00-00 dates.
---
# Deterministic Type Casting & MySQL Zero-Date Cleanup

## Operational Guidance
- Write explicit CAST blocks in your .load command file (mapping tinyint(1) to boolean, unsigned bigint carefully, and zero-dates to NULL via zero-dates-to-null) instead of relying on implicit defaults that can surprise application ORMs.
- Always add ALTER SCHEMA 'mysql_db' RENAME TO 'public' (or explicit schema targeting) and preserve lowercase identifier quoting rules cleanly for PostgreSQL.
