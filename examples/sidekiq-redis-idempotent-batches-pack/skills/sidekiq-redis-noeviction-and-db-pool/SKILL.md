---
name: sidekiq-redis-noeviction-and-db-pool
description: Protect Sidekiq workers from DB pool exhaustion and silent queue loss with dedicated noeviction Redis and synchronized ActiveRecord pools.
---
# Infrastructure & Shutdown Guardrails

## Runtime Alignment
- Run Sidekiq on a dedicated Redis instance configured with `maxmemory-policy noeviction` (separate from Rails cache Redis, which uses `allkeys-lru`).
- Size ActiveRecord `pool` >= Sidekiq `concurrency + 2` (typically `concurrency: 5–10` per process to limit GVL contention) so worker threads never raise `ActiveRecord::ConnectionTimeoutError`.
- Send `SIGTSTP` early during deploy drains (stops fetching new jobs) followed by `SIGTERM` with `-t 25` timeout matching container grace period.
