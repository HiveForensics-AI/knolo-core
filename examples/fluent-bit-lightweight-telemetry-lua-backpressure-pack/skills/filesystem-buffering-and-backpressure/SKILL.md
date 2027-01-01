---
name: filesystem-buffering-and-backpressure
description: Survive downstream SIEM or OpenSearch outages without OOM-killing DaemonSet pods.
---
# Filesystem Storage Chunks & Output Backpressure Control

## Operational Guidance
- Configure storage.type filesystem with storage.max_chunks_up and storage.total_limit_size per output so queued chunks spill to bounded local disk during collector outages.
- Set Retry_Limit thoughtfully (finite count or no_limits only with disk caps) and enable Workers on high-volume HTTP/OpenSearch outputs.
