---
name: sqlalchemy-pool-pre-ping-and-fork-safety
description: Eliminate MySQL 'server has gone away' and forked-socket corruption in SQLAlchemy with pool_pre_ping, pool_recycle, and post-fork engine.dispose().
---
# Connection Pool Resilience

## Runtime Safety
- Configure `create_engine(..., pool_pre_ping=True, pool_recycle=1800, pool_size=10, max_overflow=20, pool_timeout=30)` so stale TCP connections dropped by NAT/firewalls or DB restarts are transparently replaced before query execution.
- In pre-forked Gunicorn/Celery workers, always call `engine.dispose()` in `post_fork` / `worker_process_init` hooks so child processes never share a parent's TCP socket descriptors.
- Set explicit server-side `statement_timeout` via `connect_args` so runaway queries cannot tie up pool connections indefinitely.
