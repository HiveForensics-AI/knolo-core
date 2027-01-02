---
name: pgbackrest-full-diff-incr-and-multi-repo
description: Balance restore speed and storage cost in pgBackRest using weekly full + daily diff/incr schedules, repo retention, and dual S3/local repos.
---
# Backup Topology & Retention Rules

## Repository Architecture
- Schedule weekly `full` backups plus daily `diff` (or `incr` with `repo1-retention-full=4`) so Point-in-Time Recovery never has to replay 30 days of raw WAL segments.
- Use pgBackRest multi-repository support (`repo1` local fast storage for 10-minute restores + `repo2` cross-region S3/GCS with `repo2-cipher-type=aes-256-cbc` encryption) for true 3-2-1 disaster resilience.
- Always run `pgbackrest check` after config edits to verify `archive_command` and stanza integrity end-to-end.
