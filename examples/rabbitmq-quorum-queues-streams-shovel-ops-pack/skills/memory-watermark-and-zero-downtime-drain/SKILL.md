---
name: memory-watermark-and-zero-downtime-drain
description: Prevent flow-control lockups and upgrade brokers cleanly.
---
# Memory High Watermark Alarms & Maintenance Mode Drains

## Operational Guidance
- Keep vm_memory_high_watermark at 0.6 or lower with disk_free_limit.absolute sized above total RAM, alerting early before publishers hit credit-based blocking.
- Run rabbitmq-upgrade drain before OS patching each node so quorum leaders transfer off the node gracefully.
