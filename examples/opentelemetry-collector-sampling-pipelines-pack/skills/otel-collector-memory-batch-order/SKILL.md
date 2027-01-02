---
name: otel-collector-memory-batch-order
description: Preventing OTel Collector OOMs with first-position memory_limiter, bounded batch processors, and persistent retry queues.
---

# OTel Collector Processor Ordering, memory_limiter & Sending Queues

## Pipeline Stability Rules
- Always place memory_limiter as the **first** processor in every pipeline (before batch, attributes, or transform) with limit_mib set to ~80% of container memory and spike_limit_mib ~20% so backpressure sheds excess spans cleanly instead of triggering container OOMKill.
- Configure exporter sending_queue (enabled: true, queue_size, optional file_storage extension) and retry_on_failure with bounded max_elapsed_time so downstream backend blips do not drop telemetry or leak RAM.
