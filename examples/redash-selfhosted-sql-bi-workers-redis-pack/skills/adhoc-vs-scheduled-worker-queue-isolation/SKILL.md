---
name: adhoc-vs-scheduled-worker-queue-isolation
description: Separate Redash adhoc_worker and scheduled_worker pools so slow nightly reports never block interactive analysts.
---
# Ad-Hoc vs Scheduled RQ Worker Pool Isolation

## Operational Guidance
- Run dedicated Redash worker containers for QUEUES=queries (interactive ad-hoc runs) and QUEUES=scheduled_queries,schemas (background refreshes and schema scans) with explicit WORKERS_COUNT and REDASH_ADHOC_QUERY_TIME_LIMIT caps.
- Keep Redis sized cleanly for RQ job metadata and cached query results while setting REDASH_QUERY_RESULTS_CLEANUP_MAX_AGE to prune old cached JSON blobs from PostgreSQL.
