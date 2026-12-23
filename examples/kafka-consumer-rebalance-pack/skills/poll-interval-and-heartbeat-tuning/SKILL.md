# Tuning `max.poll.interval.ms`, `max.poll.records`, and Heartbeats

The single most common cause of production Kafka rebalance loops is a slow processing batch exceeding `max.poll.interval.ms`, causing the consumer to leave the group while still processing records.

## Balancing batch size against worst-case processing latency

- Remember the invariant: `max.poll.records * worst_case_per_record_latency` MUST stay comfortably below `max.poll.interval.ms` (default 5 minutes).
- Rather than raising `max.poll.interval.ms` to extreme values (which delays detecting genuinely hung worker threads), lower `max.poll.records` (for example from `500` to `25` or `50`) so the poll loop iterates rapidly and keeps rebalance latency low.
- Never run blocking external HTTP calls without strict timeouts inside the poll thread; if processing takes minutes, pause assigned partitions (`consumer.pause(...)`) and continue calling `poll(Duration.ZERO)` only when necessary, or offload to bounded worker queues with explicit backpressure.

## Separating liveness from processing

- `session.timeout.ms` (default 45s) and `heartbeat.interval.ms` (keep at `<= 1/3` of `session.timeout.ms`) are managed by a background heartbeat thread; GC stop-the-world pauses or container CPU throttling (`cfs_quota_us`) starves that thread and triggers spurious evictions.
