---
name: dynamic-batching-and-instance-groups
description: Balance GPU saturation against p99 inference latency budgets.
---
# Dynamic Batching Queue Delays & Instance Group Sizing

## Operational Guidance
- Configure Triton dynamic_batching with max_queue_delay_microseconds tuned to latency SLOs and preferred_batch_size aligned to TensorRT optimization profiles.
- Profile instance_group counts with Model Analyzer so multiple model instances overlap compute and H2D transfers without causing GPU context-switch thrashing.
