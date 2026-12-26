# Redis VisibilityTimeoutRedelivery & Prefetch Multiplier

## Avoiding Silent Duplicate Execution
With Redis or SQS brokers, any unacknowledged task whose runtime or countdown exceeds `visibility_timeout` (default 3600s in Redis) is redelivered to another worker while still running (`VisibilityTimeoutRedelivery`).
- Set `broker_transport_options = {'visibility_timeout': ...}` strictly greater than the longest allowed task runtime plus ETA/countdown window.
- Set `worker_prefetch_multiplier = 1` for long-running or heterogeneous tasks so one slow worker does not hoard dozens of queued fast tasks in memory.
- Never schedule days-long `eta`/`countdown` tasks directly in Redis/RabbitMQ; persist scheduled jobs in a database table and dispatch them via Celery Beat shortly before execution time.\n