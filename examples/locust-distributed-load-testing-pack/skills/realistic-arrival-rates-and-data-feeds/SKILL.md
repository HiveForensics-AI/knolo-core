---
name: realistic-arrival-rates-and-data-feeds
description: Use constant_throughput pacing and unique test-data queues to avoid coordinated omission and hot-key cache bias.
---
# Constant-Throughput Pacing & Cache-Realistic Test Data

## Operational Guidance
- Use constant_throughput(rps) or custom LoadTestShape step ramps rather than zero-wait tight loops so target RPS stays controlled and coordinated omission does not hide tail-latency spikes.
- Partition pre-seeded account IDs, tokens, and query keys across distributed workers via master-to-worker send_message queues so tests hit realistic working-set cardinality instead of a single hot Redis key.
