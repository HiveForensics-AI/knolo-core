# Fault-Tolerant Execution (FTE) for Heavy Batch ETL

## Surviving Spot Interruptions & Long Queries
- For heavy multi-hour ETL queries on spot/preemptible instances, set `retry-policy=TASK` with an S3/GCS exchange manager so a single lost worker retries only failed tasks instead of restarting the entire query from scratch.
- Keep interactive BI clusters on `retry-policy=NONE` (or `QUERY`) to preserve low-latency pipelined exchanges without exchange-spooling I/O overhead.
- Configure resource groups (`resource-groups.json`) to separate ad-hoc dashboards from heavy batch backfills with strict concurrency, CPU-time, and execution-time caps.\n