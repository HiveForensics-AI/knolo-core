# Pool Sizing, Reserve Pools & Queue Timeouts

## Protecting PostgreSQL From Connection Storms
- Size `default_pool_size` per database/user pair from the PostgreSQL primary's CPU core count and I/O concurrency (typically `2x–4x` vCPUs, bounded by `max_connections` minus superuser/replication slots), not from frontend pod replicas.
- Set `min_pool_size` modestly for latency-sensitive OLTP paths and configure `reserve_pool_size` with `reserve_pool_timeout = 3` seconds to absorb brief traffic spikes without starving health checks.
- Enforce `query_wait_timeout` (e.g. `15`–`30` seconds) and `client_idle_timeout` so wedged clients fail fast with actionable saturation errors instead of piling up unbounded queues.
- Pair PgBouncer with PostgreSQL `idle_in_transaction_session_timeout` so an application crash mid-transaction releases the backend connection promptly.\n