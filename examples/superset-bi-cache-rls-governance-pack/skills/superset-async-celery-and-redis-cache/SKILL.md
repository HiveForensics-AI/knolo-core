---
name: superset-async-celery-and-redis-cache
description: Prevent Gunicorn worker timeouts in Apache Superset by enabling async Celery queries, dedicated Redis result caching, and scheduled dashboard warmup.
---
# Apache Superset Async Queries & Result Caching

## Performance Architecture
- Enable `GLOBAL_ASYNC_QUERIES` and database-level **Asynchronous Query Execution** backed by Celery workers + a dedicated Redis `RESULTS_BACKEND` so slow analytical queries never tie up synchronous Gunicorn web workers in `superset`.
- Configure separate Redis databases/instances for `DATA_CACHE_CONFIG` (chart query results), `FILTER_STATE_CACHE_CONFIG`, and Celery broker, setting realistic per-dataset `cache_timeout` values (e.g. 300–3600s).
- Use Celery Beat cache-warmup tasks before executive Monday morning traffic spikes so key dashboards load instantaneously.
