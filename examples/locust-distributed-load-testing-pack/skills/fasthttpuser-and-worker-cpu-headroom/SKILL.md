---
name: fasthttpuser-and-worker-cpu-headroom
description: Use Locust FastHttpUser and keep worker CPU below 75% so load-generator saturation never skews latency percentiles.
---
# FastHttpUser Selection & Unbiased Worker Sizing

## Operational Guidance
- Subclass FastHttpUser (geventhttpclient) instead of HttpUser (requests) for high-RPS HTTP benchmarks to cut Python CPU overhead by 4-5x per worker process, spawning one worker process per physical vCPU.
- Monitor worker CPU utilization (CPU usage above 90% warning) during every test so load generators never saturate and skew reported response times.
