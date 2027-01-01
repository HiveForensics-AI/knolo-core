---
name: indexer-worker-concurrency-and-monitoring
description: Keep background full-text indexing from starving interactive IMAP sessions.
---
# Indexer-Worker Process Limits & Mail Search SLIs

## Operational Guidance
- Cap service indexer-worker process_limit and vsz_limit conservatively relative to CPU cores and disk IOPS.
- Monitor doveadm indexer status and journald fts_flatcurve warnings after large mailbox imports or migrations.
