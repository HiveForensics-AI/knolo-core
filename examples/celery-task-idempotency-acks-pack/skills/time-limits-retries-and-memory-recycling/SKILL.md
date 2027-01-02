# Soft/Hard Time Limits, Jittered Retries & Worker Recycling

## Keeping Worker Pools Healthy
- Configure both `soft_time_limit` (raises `SoftTimeLimitExceeded` for graceful checkpointing/cleanup) and `time_limit` (SIGKILL safety net) on every task so hung network sockets never wedge worker slots permanently.
- Use `autoretry_for=(TransientError,)`, `retry_backoff=True`, `retry_jitter=True`, and a strict `max_retries` cap to avoid retry storms against recovering downstream APIs.
- Set `worker_max_tasks_per_child` (e.g. `500`–`1000`) or `worker_max_memory_per_child` to recycle Python worker processes cleanly before C-extension memory fragmentation triggers host OOM kills.\n