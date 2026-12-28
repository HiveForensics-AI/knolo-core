---
name: batching-and-rate-limit-resources
description: Tune count/byte/period batching triggers and shared rate_limit_resources for external API sinks.
---
# Bounded Batch Policies, HTTP Retries & Shared Rate-Limit Resources

## Throughput & Backpressure Tuning
- Combine `count`, `byte_size`, and `period` inside every `batching` policy so low-volume partitions flush promptly while high-volume bursts stay below target API payload caps.
- Attach named `rate_limit_resources` and bounded `max_in_flight` on `http_client` outputs so downstream 429 limits apply clean backpressure all the way back to the input consumer.
