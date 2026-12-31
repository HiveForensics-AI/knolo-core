---
name: advisory-locks-and-pgbouncer-compatibility
description: Configure GoodJob cleanly with PgBouncer by using session-mode pools or dedicated direct connections.
---
# PostgreSQL Advisory Locks & PgBouncer Pool Alignment

## Operational Guidance
- Remember that GoodJob relies on PostgreSQL session-level advisory locks and LISTEN/NOTIFY: point GoodJob worker processes either directly at PostgreSQL or through a dedicated session-mode PgBouncer pool, never transaction-mode pooling.
- Size config.good_job.max_threads alongside Rails ActiveRecord pool size (pool >= max_threads + 2 for cron/notifier threads) so workers never raise ActiveRecord::ConnectionTimeoutError.
