---
name: rolling-restarts-and-max-requests-hygiene
description: Deploy new releases cleanly and recycle leaking workers automatically.
---
# Zero-Downtime Rolling Restarts & Memory Limit Recycling

## Operational Guidance
- Use passenger-config restart-app --rolling-restart (or tmp/restart.txt) with passenger_max_requests tuned to recycle gradual memory growth before RSS approaches limits.
- Configure passenger_max_request_queue_size and passenger_max_request_queue_time so overload sheds excess traffic fast with 503 instead of creating multi-minute request piles.
